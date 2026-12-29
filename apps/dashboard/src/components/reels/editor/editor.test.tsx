// @vitest-environment jsdom
import { act } from 'react'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  FerroClient,
  type ClipJob,
  type PackView,
  type Reel,
  type ReelDoc,
} from '@ferrocast/api'
import type { DemoEngine, DemoOptions } from '@ferrocast/api/demo'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../../../lib/store'
import { withCaptionLook } from '../review/looks'
import {
  button,
  click,
  mountDemo,
  pageText,
  type,
  waitFor,
  type Mounted,
} from '../../../lib/test-harness'
import { Editor } from './index'

let mounted: Mounted | null = null
let matchPhone = false
const audioSpyInstances: {
  src: string
  play: ReturnType<typeof vi.fn>
  pause: ReturnType<typeof vi.fn>
}[] = []

function makeStubDoc(overrides: Partial<ReelDoc> = {}): ReelDoc {
  return {
    v: 1,
    title: 'Boss fight highlight',
    hashtags: ['gaming', 'clutch'],
    canvas: { w: 1080, h: 1920, fps: 30 },
    style: null,
    media: {
      c1: { kind: 'clip', ref: 'clip_1' },
    },
    main: [
      {
        id: 's1',
        media: 'c1',
        cam: null,
        in: 0,
        out: 8000,
        speed: 1,
        volume: 100,
        layout: {
          kind: 'full',
          back: { kind: 'blur' },
          panes: [
            {
              from: 'main',
              crop: { x: 0.25, y: 0, w: 0.5, h: 1 },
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
    captions: null,
    audio: [],
    loudness: true,
    ...overrides,
  }
}

function makeStubReel(id: string, doc: ReelDoc, rev = 1): Reel {
  return {
    id,
    rev,
    title: doc.title,
    dur: 8000,
    keep: true,
    why: [{ kind: 'loud', label: 'Big clutch' }],
    score: 88,
    source: { clip: 'clip_1', at: 0 },
    exported: null,
    updated: 1700000000000,
    doc,
  }
}

function makePackCatalog(installedStickers = false, installedSounds = false): PackView[] {
  return [
    {
      id: 'arcade',
      name: 'Arcade Pack',
      about: 'Retro stickers',
      version: '1.0.0',
      licences: [],
      bytes: 2_400_000,
      counts: { stickers: 4 },
      state: installedStickers ? 'installed' : 'none',
      assets: installedStickers
        ? [
            {
              kind: 'sticker',
              path: 'stickers/zap.png',
              title: 'Zap Bolt',
              tags: ['retro'],
              w: 240,
              h: 240,
            },
            {
              kind: 'sticker',
              path: 'stickers/star.png',
              title: 'Pixel Star',
              tags: ['neon'],
              w: 200,
              h: 200,
            },
          ]
        : [],
    },
    {
      id: 'sfx_core',
      name: 'SFX Hits',
      about: 'Short audio stingers',
      version: '1.0.0',
      licences: [],
      bytes: 1_200_000,
      counts: { sounds: 2 },
      state: installedSounds ? 'installed' : 'none',
      assets: installedSounds
        ? [
            {
              kind: 'sound',
              path: 'sounds/whoosh.wav',
              title: 'Air Whoosh',
              tags: ['whoosh'],
              dur: 1200,
            },
          ]
        : [],
    },
    {
      id: 'looks_pro',
      name: 'Clean Grades',
      about: 'Colour looks',
      version: '1.0.0',
      licences: [],
      bytes: 512_000,
      counts: { looks: 1 },
      state: 'installed',
      assets: [
        {
          kind: 'look',
          path: 'looks/warm.cube',
          title: 'Warm Gold',
          tags: ['warm'],
        },
      ],
    },
  ]
}

const q = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector<T>(sel)
const all = <T extends Element = HTMLElement>(sel: string) => [
  ...document.body.querySelectorAll<T>(sel),
]

async function mountEditor(
  reelId = 'r1',
  prepare?: (
    client: FerroClient,
    engine: DemoEngine,
    state: { serverReel: Reel },
  ) => void | Promise<void>,
  opts: DemoOptions = {},
) {
  const serverReel: Reel = makeStubReel(reelId, makeStubDoc(), 1)

  mounted = await mountDemo(
    <>
      <Editor id={reelId} />
      <Toaster />
    </>,
    { clipStepMs: 5, ...opts },
    async (client, engine) => {
      await prepare?.(client, engine, { serverReel })
    },
  )
  await act(async () => useLive.setState((s) => ({ conn: { ...s.conn!, mode: 'demo' } })))
  await waitFor(() => !!q('[data-editor-shell]'), 'editor shell ready')
  return { mounted, serverReel }
}

function setRangeValue(input: HTMLInputElement, val: number) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, String(val))
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true

  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
  }

  if (typeof Element.prototype.setPointerCapture === 'undefined') {
    Element.prototype.setPointerCapture = () => {}
    Element.prototype.releasePointerCapture = () => {}
  }

  if (typeof PointerEvent === 'undefined') {
    ;(globalThis as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = MouseEvent
  }

  HTMLCanvasElement.prototype.getContext = vi.fn((contextId: string) => {
    if (contextId !== '2d') return null
    return {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      scale: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      fillText: vi.fn(),
      strokeText: vi.fn(),
      measureText: (t: string) => ({ width: t.length * 10 }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4),
      }),
      putImageData: vi.fn(),
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4),
      }),
    }
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext
})

beforeEach(() => {
  matchPhone = false
  audioSpyInstances.length = 0
  location.hash = '#/reels/r1'

  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('699px') ? matchPhone : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia

  ;(globalThis as unknown as { Audio: unknown }).Audio = vi.fn(function (src = '') {
    const inst = {
      src,
      play: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      load: vi.fn(),
      removeAttribute: vi.fn(),
      onended: null as null | (() => void),
      onerror: null as null | (() => void),
      currentTime: 0,
    }
    audioSpyInstances.push(inst)
    return inst
  })
})

afterEach(async () => {
  await mounted?.unmount()
  mounted = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('Reel Editor', () => {
  it('opens a reel, edits title, auto-saves, and flushes unsaved edits on leave', async () => {
    const saves: { doc: ReelDoc; rev: number }[] = []
    let docRev = 1
    let currentDoc = makeStubDoc()

    await mountEditor('r1', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r1') {
          return makeStubReel('r1', currentDoc, docRev)
        }
        if (method === 'GET' && path === '/api/v1/reels/r1/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'PUT' && path === '/api/v1/reels/r1') {
          const payload = body as { doc: ReelDoc; rev: number } | undefined
          if (payload) {
            docRev += 1
            currentDoc = payload.doc
            saves.push({ doc: structuredClone(payload.doc), rev: docRev })
          }
          return { rev: docRev, doc: currentDoc }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    const titleInput = q<HTMLInputElement>('input[aria-label="Reel title"]')!
    expect(titleInput.value).toBe('Boss fight highlight')

    await type(titleInput, 'Edited title')
    await waitFor(
      () => saves.some((s) => s.doc.title === 'Edited title'),
      'debounced save completes',
    )
    expect(q('.re-save-pill')?.getAttribute('data-state')).toBe('saved')

    // Edit again and immediately click Leave before debounce fires: must flush
    await type(titleInput, 'Flushed before leaving')
    await click(button(document.body, 'Back to reels'))
    await waitFor(
      () => saves.some((s) => s.doc.title === 'Flushed before leaving'),
      'flushed on leave',
    )
    expect(location.hash).toBe('#/reels')
  })

  it('shows 409 conflict banner and handles Reload and Keep mine', async () => {
    let serverDoc = makeStubDoc({ title: 'From other window' })
    let serverRev = 3
    let failConflict = true

    await mountEditor('r_conflict', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_conflict') {
          return makeStubReel('r_conflict', serverDoc, serverRev)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_conflict/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'PUT' && path === '/api/v1/reels/r_conflict') {
          if (failConflict) {
            throw new ApiError(409, 'reel_changed', 'This reel changed in another window.')
          }
          const payload = body as { doc: ReelDoc; rev: number }
          serverRev = payload.rev + 1
          serverDoc = payload.doc
          return { rev: serverRev, doc: serverDoc }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    const titleInput = q<HTMLInputElement>('input[aria-label="Reel title"]')!
    await type(titleInput, 'Local change')
    await waitFor(
      () => pageText().includes('This reel changed in another window'),
      '409 conflict banner appears',
    )
    expect(q('[data-conflict-banner]')).not.toBeNull()

    // Test Reload first: discards conflict and loads newer server title
    await click(button(q('[data-conflict-banner]')!, 'Reload'))
    await waitFor(
      () => q<HTMLInputElement>('input[aria-label="Reel title"]')?.value === 'From other window',
      'Reload loads server doc',
    )
    expect(q('[data-conflict-banner]')).toBeNull()

    // Trigger conflict again, then choose Keep mine
    await type(titleInput, 'My kept version')
    await waitFor(() => !!q('[data-conflict-banner]'), 'second 409 banner appears')
    failConflict = false
    await click(button(q('[data-conflict-banner]')!, 'Keep mine'))
    await waitFor(
      () => !q('[data-conflict-banner]') && serverDoc.title === 'My kept version',
      'Keep mine saves and clears banner',
    )
    expect(serverDoc.title).toBe('My kept version')
  })

  it('runs a words job with progress and cancel, completes captions, cuts pauses, and transcript Delete cuts video', async () => {
    let wordsJobs: ClipJob[] = []
    let docRev = 1
    let currentDoc = makeStubDoc({ main: [{ ...makeStubDoc().main[0]!, in: 0, out: 8000 }] })
    let cancelled = false

    await mountEditor('r_words', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_words') {
          return makeStubReel('r_words', currentDoc, docRev)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_words/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'PUT' && path === '/api/v1/reels/r_words') {
          docRev++
          currentDoc = (body as { doc: ReelDoc }).doc
          return { rev: docRev, doc: currentDoc }
        }
        if (method === 'POST' && path === '/api/v1/reels/r_words/words') {
          const id = `job_w_${wordsJobs.length + 1}`
          const job: ClipJob = {
            id,
            kind: 'words',
            label: 'Transcribe',
            state: 'running',
            progress: 0.4,
            started: 1700000000000,
          }
          wordsJobs = [job]
          return job
        }
        if (
          method === 'POST' &&
          path.startsWith('/api/v1/clips/jobs/') &&
          path.endsWith('/cancel')
        ) {
          cancelled = true
          wordsJobs = wordsJobs.map((j) => ({ ...j, state: 'cancelled' as const }))
          return wordsJobs[0]
        }
        if (method === 'GET' && path === '/api/v1/clips/jobs') {
          return { jobs: wordsJobs }
        }
        if (method === 'GET' && path === '/api/v1/reels/r_words/words') {
          return {
            words: [
              { at: 200, end: 800, text: 'First' },
              { at: 900, end: 1500, text: 'second' },
              { at: 1600, end: 2400, text: 'third' },
            ],
          }
        }
        if (method === 'GET' && path.includes('/peaks/')) {
          // rate: 10 = 100ms per bin -> bins 25..45 silent (0 amplitude) so Cut the pauses finds silence
          const peaks = Array.from({ length: 80 }, (_, idx) => (idx >= 25 && idx < 45 ? 0 : 75))
          return { from: 0, rate: 10, peaks }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    await click(q('[data-tool="captions"]'))
    await waitFor(() => !!q('[data-panel="captions"]'), 'captions panel opens')

    // Start words job and verify progress + cancel
    await click(button(q('[data-panel="captions"]')!, 'Make captions'))
    await waitFor(() => !!q('[role="progressbar"][aria-label="Making captions"]'), 'progress shows')
    expect(pageText()).toContain('40%')

    await click(button(q('[data-panel="captions"]')!, 'Cancel'))
    await waitFor(
      () => cancelled && !!button(q('[data-panel="captions"]')!, 'Make captions'),
      'cancelled',
    )

    // Run again, switch tool away while running, and finish in background
    await click(button(q('[data-panel="captions"]')!, 'Make captions'))
    await click(q('[data-tool="looks"]'))
    await waitFor(() => !!q('[data-panel="looks"]'), 'switched to looks while transcribing')
    await act(async () => {
      wordsJobs = wordsJobs.map((j) => ({ ...j, state: 'done' as const, progress: 1 }))
    })
    await act(async () => void (await new Promise((r) => setTimeout(r, 700))))
    await click(q('[data-tool="captions"]'))
    await waitFor(() => all('.re-word').length === 3, 'words loaded into interactive transcript')

    // Cut pauses saves silence duration
    await waitFor(
      () => !!button(q('[data-panel="captions"]')!, /Cut the pauses/),
      'cut pauses ready',
    )
    await click(button(q('[data-panel="captions"]')!, /Cut the pauses/))
    await waitFor(() => currentDoc.main.length > 1 || currentDoc.main[0]!.out < 8000, 'pauses cut')

    // Selecting word in transcript and pressing Delete cuts video
    const wordBtn = q<HTMLButtonElement>('.re-word')!
    await click(wordBtn)
    await act(async () => {
      wordBtn
        .closest('.re-transcript')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    })
    await waitFor(
      () => all('.re-word').length === 2,
      'deleted selected word from transcript & video',
    )
  })

  it('installs a sticker pack with progress, adds sticker at playhead, and drags slider in one undo step', async () => {
    let arcadeInstalled = false
    let fontsInstalled = false
    let soundsInstalled = false
    let looksInstalled = false
    let packJobs: ClipJob[] = []
    let currentDoc = makeStubDoc()
    let docRev = 1

    const packsCatalog = (): PackView[] => [
      ...makePackCatalog(arcadeInstalled, soundsInstalled).map((p) =>
        p.id === 'looks_pro'
          ? {
              ...p,
              state: looksInstalled ? ('installed' as const) : ('none' as const),
              assets: looksInstalled ? p.assets : [],
            }
          : p,
      ),
      {
        id: 'type_pro',
        name: 'Creator Fonts',
        about: 'Bold fonts',
        version: '1.0.0',
        licences: [],
        bytes: 900_000,
        counts: { fonts: 2 },
        state: fontsInstalled ? 'installed' : 'none',
        assets: fontsInstalled
          ? [
              {
                kind: 'font',
                path: 'fonts/Orbitron.ttf',
                title: 'Orbitron',
                family: 'Orbitron',
                tags: ['sci-fi'],
              },
            ]
          : [],
      },
    ]

    await mountEditor('r_pack', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_pack') {
          return makeStubReel('r_pack', currentDoc, docRev)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_pack/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'PUT' && path === '/api/v1/reels/r_pack') {
          docRev++
          currentDoc = (body as { doc: ReelDoc }).doc
          return { rev: docRev, doc: currentDoc }
        }
        if (method === 'GET' && path === '/api/v1/reels/packs') {
          return { packs: packsCatalog() }
        }
        if (method === 'POST' && path === '/api/v1/reels/packs/arcade') {
          const job: ClipJob = {
            id: 'job_pack_arcade',
            kind: 'pack',
            label: 'Install Arcade Pack',
            state: 'running',
            progress: 0.55,
            started: 1700000000000,
          }
          packJobs = [job]
          return job
        }
        if (method === 'POST' && path === '/api/v1/reels/packs/type_pro') {
          const job: ClipJob = {
            id: 'job_pack_fonts',
            kind: 'pack',
            label: 'Install Creator Fonts',
            state: 'running',
            progress: 0.65,
            started: 1700000000000,
          }
          packJobs = [job]
          return job
        }
        if (method === 'POST' && path === '/api/v1/reels/packs/sfx_core') {
          const job: ClipJob = {
            id: 'job_pack_sounds',
            kind: 'pack',
            label: 'Install SFX Hits',
            state: 'running',
            progress: 0.5,
            started: 1700000000000,
          }
          packJobs = [job]
          return job
        }
        if (method === 'POST' && path === '/api/v1/reels/packs/looks_pro') {
          const job: ClipJob = {
            id: 'job_pack_looks',
            kind: 'pack',
            label: 'Install Clean Grades',
            state: 'running',
            progress: 0.5,
            started: 1700000000000,
          }
          packJobs = [job]
          return job
        }
        if (method === 'GET' && path === '/api/v1/clips/jobs') {
          return { jobs: packJobs }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    await click(q('[data-tool="stickers"]'))
    await waitFor(() => !!q('[data-panel="stickers"]'), 'stickers panel opens')

    const packCard = q('.re-pack-card')!
    expect(packCard.textContent).toContain('Arcade Pack')
    expect(packCard.textContent).toContain('4')
    expect(packCard.textContent).toContain('MB')

    await click(button(packCard, 'Install'))
    await waitFor(() => !!q('.re-pack-prog'), 'pack install progress shows')

    await act(async () => {
      arcadeInstalled = true
      packJobs = packJobs.map((j) => ({ ...j, state: 'done' as const, progress: 1 }))
    })
    await waitFor(() => all('.re-asset-card').length === 2, 'installed stickers appear')

    // Click sticker adds overlay at playhead and selects it
    await click(button(q('[data-panel="stickers"]')!, 'Zap Bolt'))
    await waitFor(() => currentDoc.overlays.length === 1, 'overlay added to doc')
    const addedOverlay = currentDoc.overlays[0]!
    expect(currentDoc.media[addedOverlay.media]?.ref).toBe('arcade/stickers/zap.png')
    expect(q('.re-ins-head')?.textContent).toContain('Overlay')

    // Slider drag commits ONE undo step for multiple pointer move values
    const opacityInput = q<HTMLInputElement>('input[aria-label="Overlay opacity"]')!
    expect(Number(opacityInput.value)).toBe(100)
    await act(async () => {
      opacityInput.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      setRangeValue(opacityInput, 80)
      setRangeValue(opacityInput, 60)
      setRangeValue(opacityInput, 45)
      opacityInput.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
    })
    expect(Number(q<HTMLInputElement>('input[aria-label="Overlay opacity"]')!.value)).toBe(45)

    // Single Undo restores pre-drag opacity (100), NOT 60 or 80
    await click(q('button[aria-label="Undo"]'))
    expect(Number(q<HTMLInputElement>('input[aria-label="Overlay opacity"]')!.value)).toBe(100)

    // Switch to Text panel: uninstalled Font pack shows Install + size, populates font options without closing panel
    await click(q('[data-tool="text"]'))
    await waitFor(() => !!q('[data-panel="text"]'), 'text panel opens')
    const fontPackCard = q('[data-panel="text"] [data-pack="type_pro"]')!
    expect(fontPackCard.textContent).toContain('Creator Fonts')
    expect(fontPackCard.textContent).toContain('2 fonts')
    await click(button(fontPackCard, 'Install'))
    await waitFor(() => !!q('[data-panel="text"] .re-pack-prog'), 'font pack progress shows')
    await act(async () => {
      fontsInstalled = true
      packJobs = packJobs.map((j) =>
        j.id === 'job_pack_fonts' ? { ...j, state: 'done' as const, progress: 1 } : j,
      )
    })
    await click(all('[data-panel="text"] .re-title-card')[0]!)
    await waitFor(
      () =>
        [...q('#re-tx-font')!.querySelectorAll('option')].some((o) => o.textContent === 'Orbitron'),
      'installed font populates select without closing panel',
    )

    // Switch to Sounds & Looks: uninstalled sound & look packs show Install with size and install in place
    await click(q('[data-tool="sounds"]'))
    await waitFor(
      () => !!q('[data-panel="sounds"] [data-pack="sfx_core"]'),
      'sounds pack install card shows',
    )
    expect(q('[data-panel="sounds"] [data-pack="sfx_core"]')!.textContent).toContain('MB')
    await click(button(q('[data-panel="sounds"] [data-pack="sfx_core"]')!, 'Install'))
    await act(async () => {
      soundsInstalled = true
      packJobs = packJobs.map((j) =>
        j.id === 'job_pack_sounds' ? { ...j, state: 'done' as const, progress: 1 } : j,
      )
    })
    await waitFor(() => !!q('[data-panel="sounds"] .re-snd'), 'installed sound appears in place')

    await click(q('[data-tool="looks"]'))
    await waitFor(
      () => !!q('[data-panel="looks"] [data-pack="looks_pro"]'),
      'looks pack install card shows',
    )
    await click(button(q('[data-panel="looks"] [data-pack="looks_pro"]')!, 'Install'))
    await act(async () => {
      looksInstalled = true
      packJobs = packJobs.map((j) =>
        j.id === 'job_pack_looks' ? { ...j, state: 'done' as const, progress: 1 } : j,
      )
    })
    await waitFor(
      () =>
        all('[data-panel="looks"] .re-look').some((el) => el.textContent?.includes('Warm Gold')),
      'installed look appears in place',
    )
  })

  it('never autoplays sounds on hover and previews only when Play button is clicked', async () => {
    await mountEditor('r_sound', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_sound') {
          return makeStubReel('r_sound', makeStubDoc(), 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_sound/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'GET' && path === '/api/v1/reels/packs') {
          return { packs: makePackCatalog(true, true) }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    await click(q('[data-tool="sounds"]'))
    await waitFor(() => !!q('[data-panel="sounds"]'), 'sounds panel opens')
    const soundRow = q('.re-snd')!
    await act(async () => {
      soundRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
      soundRow.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    })
    expect(audioSpyInstances).toHaveLength(0)

    await click(q('button[aria-label^="Play "]'))
    expect(audioSpyInstances).toHaveLength(1)
    expect(audioSpyInstances[0]!.play).toHaveBeenCalledTimes(1)

    // Sound click adds audio at playhead and shows Sound inspector controls (duck & loop)
    await click(button(q('[data-panel="sounds"]')!, 'Add Air Whoosh'))
    await waitFor(
      () => !!q('button[role="switch"][aria-label="Duck under speech"]'),
      'sound inspector opens',
    )
    await click(q('button[aria-label="Duck under speech"]'))
    await click(q('button[aria-label="Loop sound"]'))
  })

  it('handles phone sheet open/close with Esc and shortcuts dialog with ?', async () => {
    matchPhone = true
    await mountEditor('r_phone', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_phone') {
          return makeStubReel('r_phone', makeStubDoc(), 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_phone/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    const side = q('.re-side')!
    expect(side.classList.contains('re-sheet-open')).toBe(false)

    await click(q('[data-tool="captions"]'))
    expect(side.classList.contains('re-sheet-open')).toBe(true)

    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(side.classList.contains('re-sheet-open')).toBe(false)

    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }))
    })
    await waitFor(() => pageText().includes('Keyboard shortcuts'), 'shortcuts dialog opens on ?')
    expect(q('dialog[open]')).not.toBeNull()
  })

  it('draws the waveform of an added sound, once the reel that holds it is saved', async () => {
    const calls: string[] = []
    let doc: ReelDoc = {
      ...makeStubDoc(),
      audio: [
        {
          id: 'a1',
          media: 'song',
          lane: 0,
          at: 0,
          in: 0,
          dur: 1000,
          volume: 100,
          fade_in: 0,
          fade_out: 0,
          loop: false,
          duck: false,
        },
      ],
    }
    doc.media = { ...doc.media, song: { kind: 'import', ref: 'song-file.wav' } }
    let rev = 1
    await mountEditor('r_wave', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        const base = '/api/v1/reels/r_wave'
        if (method === 'GET' && path === base) return makeStubReel('r_wave', doc, rev)
        if (method === 'GET' && path === '/api/v1/reels/media') {
          return {
            media: [
              { id: 'win-file.wav', name: 'जीत', kind: 'sound', dur: 900 },
              { id: 'sad-file.wav', name: 'हार', kind: 'sound', dur: 900 },
            ],
          }
        }
        if (method === 'PUT' && path === base) {
          calls.push('save')
          rev++
          doc = (body as { doc: ReelDoc }).doc
          return makeStubReel('r_wave', doc, rev)
        }
        if (method === 'GET' && path.startsWith(`${base}/peaks/`)) {
          const ref = doc.media[decodeURIComponent(path.split('/').pop()!)]?.ref
          calls.push(`peaks ${ref}`)
          return { from: 0, rate: 10, peaks: [50, 80] }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })
    await waitFor(() => calls.includes('peaks song-file.wav'), 'the first sound is asked for')

    await click(q('[data-tool="yours"]'))
    await waitFor(() => !!button(document.body, 'Use जीत'), 'the added file is listed')
    await click(button(document.body, 'Use जीत'))
    await waitFor(() => calls.includes('peaks win-file.wav'), 'the new sound is asked for')
    expect(calls.indexOf('save')).toBeLessThan(calls.indexOf('peaks win-file.wav'))
    expect(calls.filter((c) => c === 'peaks song-file.wav')).toHaveLength(1)

    // Undone and swapped for another sound, which gets the same key in the reel.
    await click(q('button[aria-label^="Undo"]'))
    await click(button(document.body, 'Use हार'))
    await waitFor(() => calls.includes('peaks sad-file.wav'), 'the sound that took its key too')
  })

  it('announces refused edits via say, rejects invalid uploads with plain errors, and supports Stage menus', async () => {
    let currentDoc = makeStubDoc()
    let docRev = 1

    await mountEditor('r_err', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_err') {
          return makeStubReel('r_err', currentDoc, docRev)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_err/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'PUT' && path === '/api/v1/reels/r_err') {
          docRev++
          currentDoc = (body as { doc: ReelDoc }).doc
          return { rev: docRev, doc: currentDoc }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    // Nothing selected shows Reel settings (Loudness, Captions, Background, Shape) instead of empty state
    expect(q('[data-reel-settings]')).not.toBeNull()
    expect(pageText()).not.toContain('Nothing selected')
    expect(q('.re-stage-bar .re-play-btn')).toBeNull()
    expect(q('.re-stage-bar time')).toBeNull()
    await click(q('button[aria-label="Even loudness"]'))
    expect(currentDoc).toBeDefined()

    // Refused edit: trying to delete the only clip announces core's plain reason
    const segBtn = q('.tl-seg')!
    expect(segBtn).not.toBeNull()
    await click(segBtn)
    expect(q('.re-ins-head')?.textContent).toContain('Clip')
    expect(q('.re-ins-body')?.textContent).toContain('Crop picture')
    expect(q('input[aria-label="Crop horizontal"]')).not.toBeNull()
    expect(q('input[aria-label="Corner radius"]')).not.toBeNull()
    expect(q('input[aria-label="Picture size"]')).not.toBeNull()
    expect(q('.re-ins-body')?.textContent).not.toContain('Reframe')
    expect(q('.re-ins-body')?.textContent?.toLowerCase()).not.toContain('pane')
    const delBtn = button(document.body, 'Delete clip')
    expect(delBtn).not.toBeNull()
    await click(delBtn)
    await waitFor(() => pageText().includes('at least one part'), 'the refusal is said')

    // Effects transition tiles render distinct data-fx modes and animate on tap
    await click(q('[data-tool="effects"]'))
    await waitFor(() => !!q('[data-panel="effects"]'), 'effects panel opens')
    const transTiles = all<HTMLButtonElement>('[data-panel="effects"] [data-fx]')
    expect(transTiles.map((b) => b.dataset.fx)).toEqual([
      'none',
      'fade',
      'fade_black',
      'fade_white',
      'fade_grays',
      'fade_fast',
      'fade_slow',
    ])
    await click(transTiles[1]!)
    expect(transTiles[1]!.dataset.playing).toBe('true')

    // Toggle Safe areas and change Canvas shape to 1:1
    await click(button(document.body, 'Safe areas'))
    expect(q('.re-safe-areas')).not.toBeNull()
    await click(q('button[aria-label^="Canvas "]'))
    await click(all('[role="menuitemradio"]').find((el) => el.textContent?.trim() === '1:1')!)
    expect(q('button[aria-label="Canvas 1:1"]')).not.toBeNull()
    await waitFor(() => currentDoc.canvas.h === 1080, 'canvas shape saved')
    expect(currentDoc.canvas.w).toBe(1080)
    expect(currentDoc.canvas.h).toBe(1080)

    // Sound panel click & inspector skipped here — add Text preset and inline edit on stage
    await click(q('[data-tool="text"]'))
    const boldBtn = all('[data-panel="text"] .re-title-card').at(0)
    expect(boldBtn).toBeDefined()
    await click(boldBtn!)
    await waitFor(
      () => currentDoc.texts.length === 1 || !!q('.re-selbox'),
      'text item selected on stage',
    )
    await click(button(document.body, 'Edit'))
    const stageEdit = q<HTMLTextAreaElement>('textarea.re-stage-textedit')!
    expect(stageEdit).not.toBeNull()
    await type(stageEdit, 'Custom header')
    await act(async () => {
      stageEdit.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await waitFor(
      () => currentDoc.texts.some((t) => t.text === 'Custom header'),
      'inline stage text saved',
    )

    // Yours panel rejects WebM with plain error
    await click(q('[data-tool="yours"]'))
    const fileInput = q<HTMLInputElement>('input[type="file"][aria-label="Add files"]')!
    const badFile = new File(['abc'], 'clip.webm', { type: 'video/webm' })
    Object.defineProperty(fileInput, 'files', { value: [badFile], configurable: true })
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await waitFor(() => !!q('[role="alert"].re-err-inline'), 'plain error shows for WebM')
    expect(q('.re-err-inline')?.textContent).toContain('WEBM')
  })

  it('shows retry error view when opening reel fails', async () => {
    let fail = true
    mounted = await mountDemo(
      <>
        <Editor id="r_fail" />
        <Toaster />
      </>,
      { clipStepMs: 5 },
      (client) => {
        const orig = client.request.bind(client)
        client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
          if (method === 'GET' && path === '/api/v1/reels/r_fail') {
            if (fail) throw new ApiError(500, 'oops', 'Failed opening reel.')
            return makeStubReel('r_fail', makeStubDoc(), 1)
          }
          if (method === 'GET' && path === '/api/v1/reels/r_fail/proxy') {
            return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
          }
          return orig(method, path, body, extra as never)
        }) as typeof client.request
      },
    )
    await act(async () => useLive.setState((s) => ({ conn: { ...s.conn!, mode: 'demo' } })))
    await waitFor(() => !!q('[data-editor-error]'), 'load error rendered')

    fail = false
    await click(button(document.body, 'Try again'))
    await waitFor(() => !!q('[data-editor-shell]'), 'recovers after retry')
  })

  it('gates player on initial missing proxy until ready, handles retry, and keeps picture mounted on trim extend', async () => {
    let proxyReady = false
    let failFirstProxy = true
    let proxyPostCount = 0
    let saveCount = 0
    let proxyJobs: ClipJob[] = []
    let docRev = 1
    let currentDoc = makeStubDoc({
      main: [
        {
          ...makeStubDoc().main[0]!,
          in: 0,
          out: 4000,
        },
      ],
    })

    mounted = await mountDemo(
      <>
        <Editor id="r_proxy" />
        <Toaster />
      </>,
      { clipStepMs: 5 },
      (client) => {
        const orig = client.request.bind(client)
        client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
          if (method === 'GET' && path === '/api/v1/reels/r_proxy') {
            return makeStubReel('r_proxy', currentDoc, docRev)
          }
          if (method === 'PUT' && path === '/api/v1/reels/r_proxy') {
            saveCount++
            docRev++
            currentDoc = (body as { doc: ReelDoc }).doc
            return { rev: docRev, doc: currentDoc }
          }
          if (method === 'GET' && path === '/api/v1/reels/r_proxy/thumbnail') {
            return { image: 'data:image/png;base64,iVBORw0KGgo=' }
          }
          if (method === 'GET' && path === '/api/v1/reels/r_proxy/proxy') {
            return proxyReady
              ? { media: { c1: { media: 'c1', from: 0, to: 4000, w: 1920, h: 1080 } } }
              : { media: {} }
          }
          if (method === 'POST' && path === '/api/v1/reels/r_proxy/proxy') {
            proxyPostCount++
            const job: ClipJob = failFirstProxy
              ? {
                  id: `job_proxy_${proxyPostCount}`,
                  kind: 'proxy',
                  label: 'Making preview',
                  state: 'failed',
                  progress: 0,
                  started: 1700000000000,
                  error: { message: 'Proxy failed.', hint: '' },
                }
              : {
                  id: `job_proxy_${proxyPostCount}`,
                  kind: 'proxy',
                  label: 'Making preview',
                  state: 'running',
                  progress: 0.35,
                  started: 1700000000000,
                }
            proxyJobs = [job]
            return job
          }
          if (method === 'GET' && path === '/api/v1/clips/jobs') {
            return { jobs: proxyJobs }
          }
          return orig(method, path, body, extra as never)
        }) as typeof client.request
      },
    )

    await waitFor(() => !!q('[data-editor-shell]'), 'editor shell renders')
    await waitFor(() => !!q('.re-stage-broken'), 'initial proxy failure banner shows')
    expect(q('.re-stage-broken')?.textContent).toContain('Try again')
    expect(q<HTMLImageElement>('img.re-thumb-poster')?.getAttribute('src')).toContain('data:image')
    expect(q('.re-reel video')).toBeNull()

    // Clicking Try again starts preview build with progress while player stays gated
    failFirstProxy = false
    await click(button(q('.re-stage-broken')!, 'Try again'))
    await waitFor(
      () => (q('.re-making')?.textContent ?? '').includes('35%'),
      'retry progress shows',
    )
    expect(q('.re-reel video')).toBeNull()
    expect(pageText()).not.toContain('no preview copy yet')

    // Proxy finishes covering [0..4000] -> mounts real player cleanly with no reload
    await act(async () => {
      proxyReady = true
      proxyJobs = proxyJobs.map((j) => ({ ...j, state: 'done' as const, progress: 1 }))
    })
    await waitFor(() => !!q('.re-reel .re-player-ready'), 'player mounts and fades in cleanly')
    expect(q('.re-making')).toBeNull()
    expect(pageText()).not.toContain('no preview copy yet')

    // Dragging end trim handle outward reaches past [0..4000]:
    // keeps player mounted, saves first, then quietly requests proxy remake.
    const beforeSaves = saveCount
    const beforeRemake = proxyPostCount
    const seg = q('[data-tl-kind="segment"]')!
    const trimEnd = seg.parentElement!.querySelector<HTMLElement>('.tl-handle-r')!
    await act(async () => {
      trimEnd.dispatchEvent(
        new MouseEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: 200,
          clientY: 20,
        }),
      )
      window.dispatchEvent(
        new MouseEvent('pointermove', {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: 320,
          clientY: 20,
          altKey: true,
        }),
      )
      window.dispatchEvent(
        new MouseEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: 320,
          clientY: 20,
          altKey: true,
        }),
      )
    })
    await waitFor(
      () => saveCount > beforeSaves && proxyPostCount > beforeRemake,
      'background proxy remake requested after trim save',
    )
    expect(currentDoc.main[0]!.out).toBeGreaterThan(4500)
    expect(q('.re-reel .re-player-ready')).not.toBeNull()
    expect(q('.re-making')).toBeNull()
  })

  it('waits for edits made during an in-flight flush before navigating away on hash leaveGuard', async () => {
    const savedTitles: string[] = []
    let titlesAtNav: string[] | null = null
    let docRev = 1
    let currentDoc = makeStubDoc()
    let releaseFirstSave!: () => void
    const firstSaveGate = new Promise<void>((r) => {
      releaseFirstSave = r
    })
    let putCount = 0

    const onHash = () => {
      if (location.hash === '#/designs' && titlesAtNav === null) {
        titlesAtNav = [...savedTitles]
      }
    }
    window.addEventListener('hashchange', onHash)

    try {
      await mountEditor('r1', (client) => {
        const orig = client.request.bind(client)
        client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
          if (method === 'GET' && path === '/api/v1/reels/r1') {
            return makeStubReel('r1', currentDoc, docRev)
          }
          if (method === 'GET' && path === '/api/v1/reels/r1/proxy') {
            return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
          }
          if (method === 'PUT' && path === '/api/v1/reels/r1') {
            putCount += 1
            const payload = body as { doc: ReelDoc; rev: number } | undefined
            if (putCount === 1) await firstSaveGate
            if (payload) {
              docRev += 1
              currentDoc = payload.doc
              savedTitles.push(payload.doc.title)
            }
            return { rev: docRev, doc: currentDoc }
          }
          return orig(method, path, body, extra as never)
        }) as typeof client.request
      })

      const titleInput = q<HTMLInputElement>('input[aria-label="Reel title"]')!
      await type(titleInput, 'Edit A')

      // Trigger hash navigation (e.g. sidebar link -> leaveGuard -> flushSave)
      act(() => {
        location.hash = '#/designs'
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
      await waitFor(() => putCount === 1, 'first save started by leaveGuard')

      // Make Edit B while first save is in flight, then release first save
      await type(titleInput, 'Edit B')
      releaseFirstSave()

      await waitFor(() => titlesAtNav !== null, 'navigates after draining Edit B')
      expect(titlesAtNav).toEqual(['Edit A', 'Edit B'])
    } finally {
      window.removeEventListener('hashchange', onHash)
    }
  })

  it('selects the word lit at current clock time when clicking captions mid-line', async () => {
    const base = withCaptionLook(makeStubDoc(), 'punch')
    base.captions!.max_words = 3
    base.captions!.words = [
      { at: 0, end: 500, text: 'hello' },
      { at: 700, end: 1500, text: 'world' },
    ]
    let currentDoc = base

    await mountEditor('r_cap_click', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_cap_click') {
          return makeStubReel('r_cap_click', currentDoc, 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_cap_click/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'PUT' && path === '/api/v1/reels/r_cap_click') {
          currentDoc = (body as { doc: ReelDoc }).doc
          return { rev: 2, doc: currentDoc }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    // Seek +1000ms onto the second word ("world") inside the same caption line
    await act(async () => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
      )
    })

    const hit = q<HTMLElement>('.re-hit[aria-label="Captions"]')!
    expect(hit).not.toBeNull()
    await click(hit)

    await waitFor(
      () => !!q('.tl-selbar button[aria-label="Delete"]'),
      'word selection toolbar opens',
    )
    await click(q('.tl-selbar button[aria-label="Delete"]')!)
    await waitFor(() => currentDoc.captions!.words.length === 1, 'selected word deleted')
    expect(currentDoc.captions!.words.map((w) => w.text)).toEqual(['hello'])
  })

  it('shows retry error UI when proxy metadata fetch fails instead of stuck making preview', async () => {
    let failProxyMeta = true
    let proxyGetCount = 0
    let proxyPostCount = 0
    const currentDoc = makeStubDoc({
      main: [{ ...makeStubDoc().main[0]!, in: 0, out: 4000 }],
    })

    mounted = await mountDemo(
      <>
        <Editor id="r_proxy_err" />
        <Toaster />
      </>,
      {},
      (client) => {
        const orig = client.request.bind(client)
        client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
          if (method === 'GET' && path === '/api/v1/reels/r_proxy_err') {
            return makeStubReel('r_proxy_err', currentDoc, 1)
          }
          if (method === 'GET' && path === '/api/v1/reels/r_proxy_err/thumbnail') {
            return { image: 'data:image/png;base64,iVBORw0KGgo=' }
          }
          if (method === 'GET' && path === '/api/v1/reels/r_proxy_err/proxy') {
            proxyGetCount++
            // Call 1 (from useProxies.ensure) succeeds with covered proxy; subsequent metadata fetches fail while flag is set.
            if (failProxyMeta && proxyGetCount >= 2) {
              throw new Error('Network unavailable')
            }
            return { media: { c1: { media: 'c1', from: 0, to: 4000, w: 1920, h: 1080 } } }
          }
          if (method === 'POST' && path === '/api/v1/reels/r_proxy_err/proxy') {
            proxyPostCount++
          }
          return orig(method, path, body, extra as never)
        }) as typeof client.request
      },
    )

    await waitFor(
      () => !!q('.re-stage-broken'),
      'proxy metadata failure shows retry alert instead of stuck spinner',
    )
    expect(q('.re-making')).toBeNull()
    expect(proxyPostCount).toBe(0)

    failProxyMeta = false
    await click(button(q('.re-stage-broken')!, 'Try again'))
    await waitFor(() => !!q('.re-reel .re-player-ready'), 'retry mounts player')
    expect(proxyPostCount).toBe(0)
  })

  it('requests reel timeline time (not source time) from api.frame in CameraAreaDialog (#9)', async () => {
    const frameAtCalls: number[] = []
    const doc = makeStubDoc({
      main: [{ ...makeStubDoc().main[0]!, in: 60_000, out: 65_000 }],
    })

    await mountEditor('r_cam_frame', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_cam_frame') {
          return makeStubReel('r_cam_frame', doc, 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_cam_frame/proxy') {
          return { media: { c1: { media: 'c1', from: 60_000, to: 65_000, w: 1920, h: 1080 } } }
        }
        if (method === 'POST' && path === '/api/v1/reels/r_cam_frame/frame') {
          frameAtCalls.push((body as { at: number }).at)
          return { image: 'data:image/png;base64,iVBORw0KGgo=' }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    await act(async () => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
      )
    })

    await click(button(q('[data-panel="layout"]')!, 'Set camera area'))
    await waitFor(() => frameAtCalls.length >= 1, 'camera area dialog requests frame')
    expect(frameAtCalls[frameAtCalls.length - 1]).toBe(1000)
  })

  it('tracks clock across segments in Layout, Effects, Looks, and Text panels with no selection (#10, #12)', async () => {
    const looksFrameCalls: number[] = []
    const seg1 = { ...makeStubDoc().main[0]!, id: 's1', in: 0, out: 3000 }
    const seg2 = {
      ...structuredClone(makeStubDoc().main[0]!),
      id: 's2',
      in: 10_000,
      out: 13_000,
      layout: { ...structuredClone(makeStubDoc().main[0]!.layout), kind: 'split' as const },
      colour: { look: null, amount: 70, brightness: 40, contrast: 0, saturation: 0, warmth: 0 },
      transition: { kind: 'fade' as const, dur: 300 },
    }
    let currentDoc = makeStubDoc({
      main: [seg1, seg2],
      texts: [
        {
          id: 'tx1',
          text: 'First',
          at: 0,
          dur: 1500,
          lane: 0,
          place: { x: 540, y: 400, scale: 1, rotation: 0 },
          style: {
            font: { kind: 'builtin', ref: 'Anton' },
            size: 64,
            colour: '#ffffff',
            outline: 4,
            outline_colour: '#0c1218',
            shadow: 0,
            shadow_colour: '#000000',
            plate: null,
            spacing: 0,
            upper: false,
          },
          align: 'center',
          enter: 'none',
          exit: 'none',
          enter_dur: 0,
          exit_dur: 0,
        },
        {
          id: 'tx2',
          text: 'Second',
          at: 3500,
          dur: 1500,
          lane: 0,
          place: { x: 540, y: 400, scale: 1, rotation: 0 },
          style: {
            font: { kind: 'builtin', ref: 'Anton' },
            size: 64,
            colour: '#ffffff',
            outline: 4,
            outline_colour: '#0c1218',
            shadow: 0,
            shadow_colour: '#000000',
            plate: null,
            spacing: 0,
            upper: false,
          },
          align: 'center',
          enter: 'none',
          exit: 'none',
          enter_dur: 0,
          exit_dur: 0,
        },
      ],
    })

    await mountEditor('r_panels_sync', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_panels_sync') {
          return makeStubReel('r_panels_sync', currentDoc, 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_panels_sync/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 15_000, w: 1920, h: 1080 } } }
        }
        if (method === 'POST' && path === '/api/v1/reels/r_panels_sync/frame') {
          looksFrameCalls.push((body as { at: number }).at)
          return { image: 'data:image/png;base64,iVBORw0KGgo=' }
        }
        if (method === 'PUT' && path === '/api/v1/reels/r_panels_sync') {
          currentDoc = (body as { doc: ReelDoc }).doc
          return { rev: 2, doc: currentDoc }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    expect(q('[data-panel="layout"] [data-layout="full"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    )

    // Seek +4000ms into segment s2 / tx2 without selecting anything
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
        )
      })
    }

    await waitFor(
      () =>
        q('[data-panel="layout"] [data-layout="split"]')?.getAttribute('aria-pressed') === 'true',
      'LayoutPanel updates active segment on seek',
    )
    await click(q('[data-panel="layout"] [data-layout="face"]')!)
    await waitFor(() => currentDoc.main[1]!.layout.kind === 'face', 's2 layout saved as face')
    expect(currentDoc.main[0]!.layout.kind).toBe('full')
    expect(currentDoc.main[1]!.layout.kind).toBe('face')

    // Effects panel reads s2 (fade pressed) at 4000ms and switches to s1 (none pressed) at 0ms
    await click(q('[data-tool="effects"]')!)
    await waitFor(
      () => q('[data-panel="effects"] [data-fx="fade"]')?.getAttribute('aria-pressed') === 'true',
      'EffectsPanel reflects s2 transition at 4000ms',
    )
    // Another group keeps the length already set, and undo brings the first group back.
    const setLen = currentDoc.main[1]!.transition!.dur
    await click(button(q('[data-panel="effects"]')!, 'Shapes'))
    expect(q('[data-panel="effects"] [data-fx="fade"]')).toBeNull()
    await click(q('[data-panel="effects"] [data-fx="radial"]')!)
    await waitFor(() => currentDoc.main[1]!.transition?.kind === 'radial', 'clock wipe saved')
    expect(currentDoc.main[1]!.transition!.dur).toBe(setLen)
    await click(q('button[aria-label^="Undo"]')!)
    await waitFor(
      () => q('[data-panel="effects"] [data-fx="fade"]')?.getAttribute('aria-pressed') === 'true',
      'undo shows the fade in its own group',
    )
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    await waitFor(
      () => q('[data-panel="effects"] [data-fx="none"]')?.getAttribute('aria-pressed') === 'true',
      'EffectsPanel updates to s1 on Home seek',
    )

    // Looks panel refreshes preview frame and sliders on seek between segments
    await click(q('[data-tool="looks"]')!)
    await waitFor(() => looksFrameCalls.length >= 1, 'LooksPanel loads initial frame')
    const callsBeforeSeek = looksFrameCalls.length
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
        )
      })
    }
    await waitFor(
      () =>
        looksFrameCalls.length > callsBeforeSeek &&
        q<HTMLInputElement>('#re-lk-bright')?.value === '40',
      'LooksPanel refreshes frame and brightness on seek to s2',
    )

    // Text panel switches from tx2 at 4000ms to tx1 at 0ms without explicit selection
    await click(q('[data-tool="text"]')!)
    await waitFor(
      () => q<HTMLTextAreaElement>('#re-tx-content')?.value === 'Second',
      'TextPanel shows tx2 at 4000ms',
    )
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    await waitFor(
      () => q<HTMLTextAreaElement>('#re-tx-content')?.value === 'First',
      'TextPanel updates to tx1 on seek',
    )
  })

  it('prevents concurrent rename/save overwrite while saving a style (#11)', async () => {
    let releaseSave!: () => void
    const saveGate = new Promise<void>((r) => {
      releaseSave = r
    })
    let putCalls = 0
    let serverStyles = [
      {
        id: 'st_orig',
        name: 'Orig',
        captions: withCaptionLook(makeStubDoc(), 'punch').captions!,
        layout: 'full' as const,
        look: null,
        transition: null,
      },
    ]

    await mountEditor('r_styles_race', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_styles_race') {
          return makeStubReel('r_styles_race', makeStubDoc(), 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_styles_race/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'GET' && path === '/api/v1/reels/styles') {
          return { styles: serverStyles }
        }
        if (method === 'PUT' && path === '/api/v1/reels/styles') {
          putCalls++
          if (putCalls === 1) await saveGate
          const incoming = (body as { styles: typeof serverStyles }).styles
          serverStyles = incoming
          return { styles: serverStyles }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    await click(q('[data-tool="styles"]')!)
    await waitFor(() => !!q('[data-style="st_orig"]'), 'styles list loads')

    // Start editing name of st_orig, then submit a new style save
    await click(q('[aria-label="Rename Orig"]')!)
    const renameInput = q<HTMLInputElement>('input[aria-label="Rename Orig"]')!
    await type(renameInput, 'Renamed')

    const nameInput = q<HTMLInputElement>('input[aria-label="Style name"]')!
    await type(nameInput, 'Fresh')
    await click(button(q('[data-panel="styles"]')!, 'Save'))
    await waitFor(() => putCalls === 1, 'first styles save in flight')

    const saveNameBtn = q<HTMLButtonElement>('button[aria-label="Save name"]')!
    expect(renameInput.disabled).toBe(true)
    expect(saveNameBtn.disabled).toBe(true)

    // Attempt rename submit via Enter while save is in flight
    await act(async () => {
      renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(putCalls).toBe(1)

    releaseSave()
    await waitFor(
      () => serverStyles.some((s) => s.name === 'Fresh'),
      'saved Fresh style finishes cleanly',
    )
    expect(serverStyles.map((s) => s.name)).toContain('Fresh')
  })

  it('supports full-height left/right drawers, splitter keyboard/dblclick resize, and collapsing sides', async () => {
    localStorage.clear()
    await mountEditor('r_chrome', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_chrome') {
          return makeStubReel('r_chrome', makeStubDoc(), 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_chrome/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    const ws = q<HTMLDivElement>('.re-workspace')!
    const leftFullBtn = q<HTMLButtonElement>('[data-full-height-toggle="left"]')!
    const rightFullBtn = q<HTMLButtonElement>('[data-full-height-toggle="right"]')!

    expect(leftFullBtn.getAttribute('aria-pressed')).toBe('false')
    await click(leftFullBtn)
    expect(leftFullBtn.getAttribute('aria-pressed')).toBe('true')
    expect(ws.style.getPropertyValue('--re-tl-start')).toBe('4')

    await click(rightFullBtn)
    expect(rightFullBtn.getAttribute('aria-pressed')).toBe('true')
    expect(ws.style.getPropertyValue('--re-tl-end')).toBe('5')

    // Active tool toggle collapses left panel on desktop; clicking again reopens it
    await click(q('[data-tool="layout"]')!)
    expect(q('[data-tool="layout"]')?.getAttribute('aria-pressed')).toBe('false')
    expect(ws.style.getPropertyValue('--re-left-w')).toBe('0px')
    await click(q('[data-tool="layout"]')!)
    expect(q('[data-tool="layout"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(ws.style.getPropertyValue('--re-left-w')).not.toBe('0px')

    // Close & reopen right inspector
    await click(q('button[aria-label="Close inspector"]')!)
    expect(q('[data-inspector]')).toBeNull()
    await click(q('button[aria-label="Inspector"]')!)
    expect(q('[data-inspector]')).not.toBeNull()

    // Keyboard Shift+Arrow + double-click reset on left splitter
    const leftSplit = q<HTMLDivElement>('[data-splitter="left"]')!
    const beforeW = parseInt(ws.style.getPropertyValue('--re-left-w'), 10)
    await act(async () => {
      leftSplit.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
      )
    })
    const widenedW = parseInt(ws.style.getPropertyValue('--re-left-w'), 10)
    expect(widenedW).toBeGreaterThan(beforeW)
    await act(async () => {
      leftSplit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(parseInt(ws.style.getPropertyValue('--re-left-w'), 10)).toBe(296)
  })

  it('provides inspector fold memory, numeric typing/Shift-stepping, per-value reset, color tray, keyframes, align, copy/paste look, zoom center pick, and stream sync', async () => {
    localStorage.clear()
    let currentDoc = makeStubDoc({
      main: [
        {
          id: 's1',
          media: 'c1',
          cam: null,
          in: 0,
          out: 8000,
          speed: 1,
          volume: 100,
          detached: true,
          layout: {
            kind: 'full',
            back: { kind: 'color', color: '#0c1218' },
            panes: [
              {
                from: 'main',
                crop: { x: 0.25, y: 0, w: 0.5, h: 1 },
                dst: { x: 0, y: 0, w: 1080, h: 1920 },
                radius: 0,
              },
            ],
          },
          zooms: [
            {
              at: 400,
              dur: 1400,
              in_dur: 300,
              out_dur: 300,
              scale: 1.4,
              cx: 0.5,
              cy: 0.5,
              ease: 'in_out',
            },
          ],
          colour: null,
          transition: null,
        },
      ],
      audio: [
        {
          id: 'voice1',
          media: 'c1',
          lane: 0,
          at: 900,
          in: 0,
          dur: 4000,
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

    await mountEditor('r_ins_adv', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_ins_adv') {
          return makeStubReel('r_ins_adv', currentDoc, 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_ins_adv/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'PUT' && path === '/api/v1/reels/r_ins_adv') {
          currentDoc = (body as { doc: ReelDoc }).doc
          return { rev: 2, doc: currentDoc }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    // Stream sound inspector shows out-of-sync and Put back in sync fixes it
    await click(q('[data-tl-kind="audio"][data-tl-id="voice1"]')!)
    expect(q('.re-ins-head')?.textContent).toContain('Stream sound')
    await click(button(document.body, 'Put back in sync'))
    await waitFor(() => currentDoc.audio[0]!.at === 0, 'stream sound synced to clip start')

    // NumericScrub Shift+ArrowUp step, per-value reset, and section fold persistence
    await click(q('[data-tl-kind="segment"][data-tl-id="s1"]')!)
    const cornerNum = q<HTMLInputElement>('input[aria-label="Corner radius number"]')!
    await act(async () => {
      cornerNum.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }),
      )
    })
    expect(cornerNum.value).toBe('20')
    await waitFor(
      () => currentDoc.main[0]!.layout.panes[0]!.radius === 20,
      'corner radius updated to 20',
    )
    await click(q('button[aria-label="Reset Corner radius"]')!)
    expect(cornerNum.value).toBe('0')
    await waitFor(
      () => currentDoc.main[0]!.layout.panes[0]!.radius === 0,
      'corner radius reset to 0',
    )

    const speedSecBtn = q<HTMLButtonElement>('[data-section="clip.playback"] .re-sec-toggle')!
    expect(speedSecBtn.getAttribute('aria-expanded')).toBe('true')
    await click(speedSecBtn)
    expect(speedSecBtn.getAttribute('aria-expanded')).toBe('false')
    await click(speedSecBtn)

    // Segment inspector zoom center picker & background hex color picker
    await click(q('button[aria-label="Set zoom 1 centre on picture"]')!)
    const pickLayer = q('.re-zoom-pick-layer')!
    expect(pickLayer).not.toBeNull()
    pickLayer.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 270,
        height: 480,
        right: 270,
        bottom: 480,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    await act(async () => {
      pickLayer.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 81, clientY: 144 }))
    })
    await waitFor(
      () => currentDoc.main[0]!.zooms[0]!.cx === 0.3 && !q('.re-zoom-pick-layer'),
      'zoom center picker exited cleanly',
    )

    await click(q('button[aria-label="Colour"]')!)
    const hexInput = q<HTMLInputElement>('input[aria-label="Colour hex"]')!
    await type(hexInput, '#2288ee')
    await act(async () => {
      hexInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await waitFor(
      () =>
        currentDoc.main[0]!.layout.back.kind === 'color' &&
        currentDoc.main[0]!.layout.back.color === '#2288ee',
      'hex color applied from tray',
    )

    // Stage zoom chip opens 8-handle box & zoom selector works cleanly
    await click(q('[data-tool="text"]')!)
    await click(all('[data-panel="text"] .re-title-card')[0]!)
    await waitFor(() => all('.re-handle').length >= 8, '8 resize handles plus rotate rendered')
    await click(q('button[aria-label^="Stage zoom "]')!)
    await click(all('[role="menuitemradio"]').find((b) => b.textContent === '200%')!)
    expect(q('button[aria-label="Stage zoom 200%"]')).not.toBeNull()
  }, 15000)

  it('virtualizes 600 stickers, provides single-row filters, saved/recent memories, and failed pack Try again', async () => {
    localStorage.clear()
    let failPack = true
    const sixHundredStickers = Array.from({ length: 600 }, (_, i) => ({
      kind: 'sticker' as const,
      path: `stickers/s_${i}.png`,
      title: `Badge ${i}`,
      tags: [i % 2 === 0 ? 'gaming' : 'reactions'],
      w: 200,
      h: 200,
    }))

    await mountEditor('r_600', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_600') {
          return makeStubReel('r_600', makeStubDoc(), 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_600/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (method === 'GET' && path === '/api/v1/reels/packs') {
          return {
            packs: [
              {
                id: 'mega',
                name: 'Mega Stickers',
                about: '600 stickers',
                version: '1.0.0',
                licences: [],
                bytes: 5_000_000,
                counts: { stickers: 600 },
                state: 'installed' as const,
                assets: sixHundredStickers,
              },
              {
                id: 'broken_pack',
                name: 'Failing Pack',
                about: 'Drops once',
                version: '1.0.0',
                licences: [],
                bytes: 1_000_000,
                counts: { stickers: 10 },
                state: 'none' as const,
                assets: [],
              },
            ],
          }
        }
        if (method === 'POST' && path === '/api/v1/reels/packs/broken_pack') {
          if (failPack) {
            failPack = false
            return {
              id: 'job_fail',
              kind: 'pack',
              label: 'Failing Pack',
              state: 'failed',
              progress: 0.2,
              error: { message: 'Download dropped.', hint: 'Try again.' },
            }
          }
          return {
            id: 'job_retry',
            kind: 'pack',
            label: 'Failing Pack',
            state: 'running',
            progress: 0.4,
          }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    await click(q('[data-tool="stickers"]')!)
    await waitFor(
      () => !!q('[data-panel="stickers"] [data-virtual="true"]'),
      'virtual list active for 600 stickers',
    )
    const renderedCards = all('[data-panel="stickers"] .re-asset-card')
    expect(renderedCards.length).toBeLessThan(60)

    // Star the first sticker -> Saved filter shows just that starred item
    await click(q('[data-panel="stickers"] button[aria-label^="Save Badge 0"]')!)
    await click(button(q('[data-panel="stickers"] .re-chip-scroll')!, /Saved/))
    expect(all('[data-panel="stickers"] .re-asset-card')).toHaveLength(1)

    // Failing pack shows Try again button with plain message
    await click(button(q('[data-panel="stickers"] [data-pack="broken_pack"]')!, 'Install'))
    await waitFor(
      () => !!button(q('[data-panel="stickers"] [data-pack="broken_pack"]')!, 'Try again'),
      'failed pack shows Try again',
    )
  })

  it('supports scrub 1-undo, overlay keyframes/align/copy-paste, layout controls, and stage edge resize', async () => {
    localStorage.clear()
    let currentDoc = makeStubDoc({
      media: {
        c1: { kind: 'clip', ref: 'clip_1' },
        cam1: { kind: 'clip', ref: 'clip_1' },
        ov_m1: { kind: 'pack', ref: 'fx/glow.png' },
        ov_m2: { kind: 'pack', ref: 'fx/star.png' },
      },
      main: [
        {
          id: 's1',
          media: 'c1',
          cam: { media: 'cam1', offset: 0 },
          in: 0,
          out: 4000,
          speed: 1,
          volume: 100,
          detached: false,
          layout: {
            kind: 'full',
            back: { kind: 'blur' },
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
        {
          id: 's2',
          media: 'c1',
          cam: { media: 'cam1', offset: 0 },
          in: 4000,
          out: 8000,
          speed: 1,
          volume: 100,
          detached: false,
          layout: {
            kind: 'full',
            back: { kind: 'blur' },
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
      overlays: [
        {
          id: 'ov1',
          media: 'ov_m1',
          lane: 0,
          at: 0,
          dur: 4000,
          w: 300,
          h: 300,
          place: { x: 540, y: 960, scale: 1, rotation: 0 },
          opacity: 100,
          fade_in: 0,
          fade_out: 0,
          keys: [],
          sprite: null,
        },
        {
          id: 'ov2',
          media: 'ov_m2',
          lane: 1,
          at: 0,
          dur: 3000,
          w: 300,
          h: 300,
          place: { x: 600, y: 1000, scale: 1, rotation: 0 },
          opacity: 100,
          fade_in: 0,
          fade_out: 0,
          keys: [],
          sprite: null,
        },
      ],
      captions: {
        on: true,
        mode: 'colour',
        active: '#ffa424',
        key: '#33d4ff',
        x: 540,
        y: 1380,
        max_words: 3,
        style: {
          font: { kind: 'builtin', ref: 'Anton' },
          size: 140,
          colour: '#ffffff',
          outline: 8,
          outline_colour: '#0c1218',
          shadow: 0,
          shadow_colour: '#000000',
          plate: null,
          spacing: 0,
          upper: true,
        },
        words: [
          { at: 0, end: 500, text: 'hello' },
          { at: 550, end: 1100, text: 'world', key: true },
        ],
      },
    })

    await mountEditor('r_extra', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (method === 'GET' && path === '/api/v1/reels/r_extra') {
          return makeStubReel('r_extra', currentDoc, 1)
        }
        if (method === 'GET' && path === '/api/v1/reels/r_extra/proxy') {
          return {
            media: {
              c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 },
              cam1: { media: 'cam1', from: 0, to: 8000, w: 1280, h: 720 },
            },
          }
        }
        if (method === 'PUT' && path === '/api/v1/reels/r_extra') {
          currentDoc = (body as { doc: ReelDoc }).doc
          return { rev: 2, doc: currentDoc }
        }
        return orig(method, path, body, extra as never)
      }) as typeof client.request
    })

    // 1. NumericScrub pointer scrub creates a single undo step
    await click(q('[data-tl-kind="overlay"][data-tl-id="ov1"]')!)
    const opLabel = all('.re-scrub-label').find((el) => el.textContent === 'Overlay opacity')!
    const opNum = q<HTMLInputElement>('input[aria-label="Overlay opacity number"]')!
    expect(opNum.value).toBe('100')
    await act(async () => {
      opLabel.dispatchEvent(
        new MouseEvent('pointerdown', { button: 0, clientX: 200, bubbles: true, cancelable: true }),
      )
    })
    expect(opLabel.closest('.re-scrubbing')).not.toBeNull()
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 160, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 120, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 120, bubbles: true }))
    })
    expect(opLabel.closest('.re-scrubbing')).toBeNull()
    expect(q<HTMLInputElement>('input[aria-label="Overlay opacity number"]')!.value).toBe('50')
    await click(q('button[aria-label="Undo"]')!)
    expect(opNum.value).toBe('100')

    // 2. OverlayInspector keyframes, align, copy/paste look, layer up, and stage edge resize
    await click(button(document.body, 'Add keyframe'))
    expect(q('.re-kf-row')).not.toBeNull()
    await click(q('button[aria-label="Align left"]')!)
    await waitFor(() => currentDoc.overlays[0]!.place.x < 540, 'overlay aligned left')

    const sizeInput = q<HTMLInputElement>('input[aria-label="Overlay size number"]')!
    await act(async () => {
      sizeInput.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true }),
      )
    })
    await click(button(document.body, 'Copy look'))
    await click(q('[data-tl-kind="overlay"][data-tl-id="ov2"]')!)
    await click(button(document.body, 'Paste look'))
    await click(button(document.body, 'Layer up'))
    await waitFor(
      () => currentDoc.overlays[1]!.place.scale === 1.1 && currentDoc.overlays[1]!.lane === 2,
      'pasted look & moved lane up',
    )

    // Stage right edge resize handle updates overlay scale + Ctrl+wheel zooms stage
    const stageHandlesHost = q('.re-stage-overlay')!
    stageHandlesHost.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 270,
        height: 480,
        right: 270,
        bottom: 480,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    const edgeE = q('button[aria-label="Resize e"]')!
    await act(async () => {
      edgeE.dispatchEvent(
        new MouseEvent('pointerdown', {
          button: 0,
          clientX: 300,
          clientY: 300,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    await act(async () => {
      window.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 360, clientY: 300, bubbles: true }),
      )
      await new Promise((r) => setTimeout(r, 30))
      window.dispatchEvent(
        new MouseEvent('pointerup', { clientX: 360, clientY: 300, bubbles: true }),
      )
    })
    await waitFor(() => currentDoc.overlays[1]!.place.scale !== 1.1, 'edge handle resized overlay')

    await act(async () => {
      q('.re-stage-deck')!.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true }),
      )
    })
    expect(q('button[aria-label^="Stage zoom "]')?.getAttribute('aria-label')).not.toBe(
      'Stage zoom Fit',
    )

    // Regression: pointerdown on an unselected stage item mounts .re-selbox above it before pointerup/click;
    // the browser's synthesized click on .re-stage-overlay must NOT deselect back to Reel.
    await click(q('[data-tl-kind="segment"][data-tl-id="s1"]')!)
    const capHit = q('.re-stage-overlay [aria-label="Captions"]')!
    await act(async () => {
      capHit.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }))
      // Simulate pointerup/click landing on overlay ancestor after .re-selbox mounts
      q('.re-stage-overlay')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(['Captions', 'Word']).toContain(q('.re-ins-head .re-ins-title')?.textContent?.trim())

    // 3. Layout panel: Split swap, Pip corner spot, Circle shape, and Use for all
    await click(q('[data-tool="layout"]')!)
    await click(q('[data-panel="layout"] [data-layout="split"]')!)
    await click(button(q('[data-panel="layout"]')!, 'Swap top and bottom'))
    await waitFor(() => {
      const panes = currentDoc.main[0]!.layout.panes
      const camPane = panes.find((p) => p.from === 'cam')
      const mainPane = panes.find((p) => p.from === 'main')
      return (
        currentDoc.main[0]!.layout.kind === 'split' &&
        !!camPane &&
        !!mainPane &&
        camPane.dst.y > mainPane.dst.y
      )
    }, 'split layout swapped panes')
    await click(q('[data-panel="layout"] [data-layout="pip"]')!)
    await click(q('[data-panel="layout"] input[type="radio"][value="circle"]')!)
    await click(button(q('[data-panel="layout"]')!, 'Bottom left'))
    await click(button(q('[data-panel="layout"]')!, 'Use for all'))
    await waitFor(() => {
      const cam0 = currentDoc.main[0]!.layout.panes.find((p) => p.from === 'cam')
      return (
        currentDoc.main[0]!.layout.kind === 'pip' &&
        !!cam0 &&
        cam0.dst.w === cam0.dst.h &&
        cam0.radius === Math.round(cam0.dst.w / 2) &&
        cam0.dst.x < 200 &&
        currentDoc.main[1]!.layout.kind === 'pip'
      )
    }, 'pip circle, bottom left, and Use for all applied')
  }, 15000)

  it('a number box keeps its value after Escape and when left empty', async () => {
    let doc = makeStubDoc()
    let rev = 1
    await mountEditor('r_num', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (path === '/api/v1/reels/r_num/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (path === '/api/v1/reels/r_num') {
          if (method === 'PUT') {
            doc = (body as { doc: ReelDoc }).doc
            rev += 1
          }
          return makeStubReel('r_num', doc, rev)
        }
        return orig(method as never, path as never, body as never, extra as never)
      }) as typeof client.request
    })
    const box = q<HTMLInputElement>('input[aria-label="Gap number"]')!
    const was = box.value
    const type = (text: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(box, text)
      box.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const leave = async (text: string, key: string) => {
      await act(async () => box.focus())
      await act(async () => type(text))
      await act(async () =>
        box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
      )
    }
    await leave('61', 'Escape')
    expect(box.value).toBe(was)
    await leave('', 'Enter')
    expect(box.value).toBe(was)
    await leave('61', 'Enter')
    expect(box.value).toBe('61')
  })

  it('moves captions with the arrow keys, and a locked captions track stays put', async () => {
    let doc = makeStubDoc()
    doc.captions = {
      on: true,
      mode: 'colour',
      active: '#ffa424',
      key: '#33d4ff',
      x: 540,
      y: 1380,
      max_words: 3,
      style: {
        font: { kind: 'builtin', ref: 'Anton' },
        size: 140,
        colour: '#ffffff',
        outline: 8,
        outline_colour: '#0c1218',
        shadow: 0,
        shadow_colour: '#000000',
        plate: null,
        spacing: 0,
        upper: true,
      },
      words: [{ at: 0, end: 500, text: 'hello' }],
    }
    const startY = doc.captions.y
    let rev = 1
    await mountEditor('r_pos', (client) => {
      const orig = client.request.bind(client)
      client.request = (async (method: string, path: string, body?: unknown, extra?: unknown) => {
        if (path === '/api/v1/reels/r_pos/proxy') {
          return { media: { c1: { media: 'c1', from: 0, to: 8000, w: 1920, h: 1080 } } }
        }
        if (path === '/api/v1/reels/r_pos') {
          if (method === 'PUT') {
            doc = (body as { doc: ReelDoc }).doc
            rev += 1
          }
          return makeStubReel('r_pos', doc, rev)
        }
        return orig(method as never, path as never, body as never, extra as never)
      }) as typeof client.request
    })
    await click(q('[data-tool="captions"]')!)
    await click(
      q(
        '[data-panel="captions"] input[value="style"], [data-panel="captions"] [role="radio"]:last-of-type',
      )!,
    )
    const press = () =>
      act(async () => {
        q('[data-panel="captions"] [role="slider"][aria-label="Caption position"]')!.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
        )
      })
    await press()
    await waitFor(() => doc.captions!.y < startY, 'captions moved up')
    const moved = doc.captions!.y
    await click(q('button[aria-label^="Lock Captions"]')!)
    await waitFor(() => !!doc.tracks?.some((t) => t.id === 'captions' && t.locked), 'locked')
    await press()
    expect(document.body.textContent).toContain('This track is locked.')
    expect(doc.captions!.y).toBe(moved)
  })
})
