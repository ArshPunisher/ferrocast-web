// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClipsApi, ReelDoc } from '@ferrocast/api'
import { createReelStore } from '../core/store'
import { createClock } from '../player'
import { EditorProvider } from './context'
import { ExportDialog } from './export-dialog'
import type { Jobs } from '../review/use-jobs'

HTMLDialogElement.prototype.showModal = function showModal() {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close = function close() {
  this.removeAttribute('open')
}

const doc: ReelDoc = {
  v: 1,
  title: 'Clutch moment',
  hashtags: [],
  canvas: { w: 1080, h: 1920, fps: 60 },
  style: null,
  media: {},
  main: [],
  overlays: [],
  texts: [],
  captions: null,
  audio: [],
  loudness: true,
}

describe('ExportDialog cover frame picker', () => {
  let host: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    host = document.body.appendChild(document.createElement('div'))
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    host.remove()
    document.body.innerHTML = ''
  })

  async function mount(apiOver: Record<string, unknown> = {}) {
    const api = {
      export: vi.fn(),
      hookFrames: vi.fn(async () => ({
        frames: [
          { at_ms: 1200, score: 88, label: 'Sharpest', image: 'data:image/png;base64,AA==' },
          { at_ms: 3400, score: 80, label: 'Key moment', image: 'data:image/png;base64,BB==' },
          { at_ms: 5800, score: 75, label: 'Balanced', image: 'data:image/png;base64,CC==' },
        ],
      })),
      exportThumbnail: vi.fn(async () => ({
        file: 'clutch-moment-thumb.png',
        width: 1080,
        height: 1920,
        bytes: 12000,
      })),
      ...apiOver,
    }
    const store = createReelStore({ id: 'r1', doc, rev: 1 })
    const clock = createClock()
    const clipsApi = {
      list: vi.fn(async () => ({ clips: [], folder: '/clips' })),
    } as unknown as ClipsApi
    const jobs = { jobs: [], add: vi.fn() } as unknown as Jobs

    await act(async () => {
      root = createRoot(host)
      root.render(
        <EditorProvider
          value={{
            api: api as never,
            reelId: 'r1',
            store,
            clock,
            sizes: {},
            copies: 0,
            peaks: {},
            names: {},
            say: () => undefined,
          }}
        >
          <ExportDialog open onClose={() => undefined} clipsApi={clipsApi} jobs={jobs} />
        </EditorProvider>,
      )
    })
    await act(async () => {
      await Promise.resolve()
    })
    return { api }
  }

  it('loads hook frames lazily, switches selection, and exports PNG cover', async () => {
    const { api } = await mount()
    expect(api.hookFrames).not.toHaveBeenCalled()

    const findBtn = [...document.body.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Find best frames',
    )!
    await act(async () => {
      findBtn.click()
    })
    expect(api.hookFrames).toHaveBeenCalledWith('r1')

    const radios = [...document.body.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    expect(radios).toHaveLength(3)
    expect(radios[0]?.getAttribute('aria-checked')).toBe('true')

    await act(async () => {
      radios[1]?.click()
    })
    expect(radios[1]?.getAttribute('aria-checked')).toBe('true')

    const saveBtn = [...document.body.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Save PNG cover',
    )!
    await act(async () => {
      saveBtn.click()
    })
    expect(api.exportThumbnail).toHaveBeenCalledWith('r1', {
      at_ms: 3400,
      name: expect.any(String),
    })
  })

  it('shows a calm alert when finding frames fails', async () => {
    await mount({
      hookFrames: vi.fn(async () => {
        throw new Error('ffmpeg unavailable')
      }),
    })
    const findBtn = [...document.body.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Find best frames',
    )!
    await act(async () => {
      findBtn.click()
    })
    expect(document.body.querySelector('[role="alert"]')).not.toBeNull()
  })
})
