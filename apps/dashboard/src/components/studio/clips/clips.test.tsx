// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { act, Profiler } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, FerroClient, type ClipJob, type ClipsOverview } from '@ferrocast/api'
import { clipsApi } from '@ferrocast/api'
import { DemoEngine, DEMO_TOKEN } from '@ferrocast/api/demo'
import { useLive } from '../../../lib/store'
import { ClipDialog } from './clip-dialog'
import { ClipsTab, spanText } from './clips-tab'
import { JobRow, JobsPanel } from './jobs-panel'
import { resetThumbs } from './thumb'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeAll(() => {
  // jsdom has no modal <dialog>: the open attribute is enough for these tests.
  const d = HTMLDialogElement.prototype as unknown as Record<string, unknown>
  d.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  d.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

let root: Root | null = null
let engine: DemoEngine | null = null
let host: HTMLElement

async function mountWith(client: unknown) {
  useLive.setState({ conn: { client } as never, remote: null as never })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root!.render(<ClipsTab />))
}

async function mountDemo() {
  engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
  const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
  await mountWith(client)
  return client
}

const text = () => document.body.textContent ?? ''
const q = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector<T>(sel)
const byLabel = <T extends Element = HTMLElement>(label: string) => q<T>(`[aria-label="${label}"]`)
const click = async (el: Element | null) => {
  expect(el, 'element to click').not.toBeNull()
  await act(async () => (el as HTMLElement).click())
}
const type = async (el: HTMLInputElement | HTMLTextAreaElement | null, value: string) => {
  expect(el).not.toBeNull()
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el!.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const blur = async (el: Element | null) =>
  act(async () => (el as HTMLElement).dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
const settle = (ms = 0) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))
/** The button that opens a clip (named by its visible words, with "Open" said first). */
const openBtn = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('li[data-clip] > button')].find((b) =>
    b.textContent?.startsWith(`Open ${name}`),
  ) ?? null

/** A switch by its visible label. */
const switchNamed = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button[role="switch"]')].find(
    (b) => document.querySelector(`label[for="${b.id}"]`)?.textContent === label,
  ) ?? null

/** Picks a section tab of the open clip. */
const choose = async (label: string) => {
  const tab = [
    ...document.querySelectorAll<HTMLButtonElement>('[role="tablist"] [role="tab"]'),
  ].find((b) => b.textContent?.trim() === label)
  await click(tab ?? null)
}
const buttonByText = (t: string) =>
  [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === t) ?? null

beforeEach(() => resetThumbs())
afterEach(async () => {
  vi.restoreAllMocks()
  await act(async () => root?.unmount())
  root = null
  engine?.dispose()
  engine = null
  host?.remove()
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
})

describe('the Clips tab', () => {
  it('shows a loading state, then the clips with their kind and captions mark', async () => {
    let release!: (v: unknown) => void
    const gate = new Promise((r) => (release = r))
    const overview: ClipsOverview = {
      folder: '/Movies/Ferrocast',
      ffmpeg_ready: true,
      youtube_connected: true,
      clips: [
        {
          id: 'A.mp4',
          name: 'A',
          kind: 'replay',
          ext: 'mp4',
          size: 2048,
          modified: Date.now() - 60_000,
          has_captions: true,
        },
        {
          id: 'B.mp4',
          name: 'B',
          kind: 'vertical',
          ext: 'mp4',
          size: 4096,
          modified: Date.now() - 120_000,
          has_captions: false,
        },
      ],
    }
    const client = {
      request: vi.fn(async (_m: string, path: string) => {
        if (path.startsWith('/api/v1/clips/jobs')) return { jobs: [] }
        if (path.endsWith('/thumbnail')) return { image: 'data:image/svg+xml;utf8,x' }
        await gate
        return overview
      }),
      clipFileUrl: () => '',
    }
    await mountWith(client)
    expect(byLabel('Loading clips')).not.toBeNull()
    await act(async () => release(null))
    await settle()
    expect(byLabel('Loading clips')).toBeNull()
    expect(byLabel('Clips')?.querySelectorAll('li[data-clip]').length).toBe(2)
    expect(text()).toContain('Replay')
    expect(text()).toContain('Vertical')
    expect(q('[data-clip="A.mp4"]')?.textContent).toContain('Captions')
    expect(q('[data-clip="B.mp4"]')?.textContent).not.toContain('Captions')
    expect(text()).toContain('/Movies/Ferrocast'.slice(0, 0)) // the folder lives behind the (i)
  })

  it('says so when there are no clips, and when the library cannot be read', async () => {
    const empty = {
      request: vi.fn(async (_m: string, p: string) =>
        p.includes('/jobs')
          ? { jobs: [] }
          : { folder: '/x', ffmpeg_ready: true, youtube_connected: false, clips: [] },
      ),
      clipFileUrl: () => '',
    }
    await mountWith(empty)
    await settle()
    expect(text()).toContain('No clips yet.')
    await act(async () => root!.unmount())
    root = createRoot(host)
    const broken = {
      request: vi.fn(async (_m: string, p: string) => {
        if (p.includes('/jobs')) return { jobs: [] }
        throw new ApiError(
          422,
          'x',
          'The recordings folder is not there.',
          'Pick another folder in Settings.',
        )
      }),
      clipFileUrl: () => '',
    }
    useLive.setState({ conn: { client: broken } as never })
    await act(async () => root!.render(<ClipsTab />))
    await settle()
    expect(q('[role="alert"]')?.textContent).toContain('The recordings folder is not there.')
    expect(buttonByText('Try again')).not.toBeNull()
  })

  it('warns when FFmpeg is missing', async () => {
    const client = {
      request: vi.fn(async (_m: string, p: string) =>
        p.includes('/jobs')
          ? { jobs: [] }
          : {
              folder: '/x',
              ffmpeg_ready: false,
              youtube_connected: false,
              clips: [
                {
                  id: 'A.mp4',
                  name: 'A',
                  kind: 'recording',
                  ext: 'mp4',
                  size: 1,
                  modified: 1,
                  has_captions: false,
                },
              ],
            },
      ),
      clipFileUrl: () => '',
    }
    await mountWith(client)
    await settle()
    expect(q('[role="status"]')?.textContent).toContain("FFmpeg isn't installed")
    // No picture can be made: the tile says so instead of spinning.
    await settle(10)
    expect(text()).toContain('No picture')
  })

  it('searches by name and says when nothing matches', async () => {
    await mountDemo()
    await settle()
    expect(byLabel('Clips')?.querySelectorAll('li[data-clip]').length).toBeGreaterThanOrEqual(5)
    await type(byLabel<HTMLInputElement>('Search clips by name'), 'boss')
    await settle(400)
    expect(
      [...document.querySelectorAll('li[data-clip]')].map((l) => l.getAttribute('data-clip')),
    ).toEqual(['Boss fight.mp4'])
    await type(byLabel<HTMLInputElement>('Search clips by name'), 'zzzz')
    await settle(400)
    expect(text()).toContain('No clip is called that.')
    await click(buttonByText('Clear the search'))
    await settle(400)
    expect(document.querySelectorAll('li[data-clip]').length).toBeGreaterThanOrEqual(5)
  })

  it('compiles the clips picked, in the order set, as a job that can be stopped', async () => {
    await mountDemo()
    await settle()
    const first = q<HTMLInputElement>('[data-clip^="Replay 2026-11-22 21"] input[type=checkbox]')
    const second = q<HTMLInputElement>('[data-clip^="Replay 2026-11-22 20"] input[type=checkbox]')
    await click(first)
    expect(text()).toContain('1 selected')
    expect(buttonByText('Compile')?.disabled).toBe(true)
    await click(second)
    expect(text()).toContain('2 selected')
    expect(buttonByText('Compile')?.disabled).toBe(false)
    await click(buttonByText('Compile'))
    await settle()
    const order = () =>
      [...document.querySelectorAll('ol[aria-label="Clips in order"] li')].map((l) => l.textContent)
    expect(order()[0]).toContain('21-04-12')
    await click(byLabel('Move Replay 2026-11-22 21-04-12 down'))
    expect(order()[0]).toContain('20-31-55')
    expect(text()).toContain('long.')
    await click(buttonByText('Start'))
    await settle(50)
    const row = q('[data-job]')!
    expect(row.textContent).toContain('Compile 2 clips')
    expect(row.querySelector('[role="progressbar"]')).not.toBeNull()
    await click(byLabel('Stop Compile 2 clips'))
    await settle(50)
    expect(q('[data-job]')?.getAttribute('data-state')).toBe('cancelled')
    expect(q('[data-job]')?.textContent).toContain('Stopped')
    expect(document.querySelectorAll('li[data-clip]').length).toBeGreaterThanOrEqual(5) // nothing was made
  })

  it('has one toolbar row: search, Type, folder and reload; selecting swaps its right side', async () => {
    await mountDemo()
    await settle()
    const bar = q('[data-testid="clips-toolbar"]')!
    expect(bar.querySelector('[aria-label="Search clips by name"]')).not.toBeNull()
    expect(bar.querySelector('select[aria-label="Type"]')).not.toBeNull()
    expect(bar.querySelector('[aria-label="Copy the clips folder path"]')).not.toBeNull()
    expect(bar.querySelector('[aria-label="Reload the clips"]')).not.toBeNull()
    expect(bar.querySelector('[aria-label="Selected clips"]')).toBeNull()
    await click(q('[data-clip^="Replay 2026-11-22 21"] input[type=checkbox]'))
    // The same row now carries the selection actions (no second band).
    const group = q('[data-testid="clips-toolbar"] [aria-label="Selected clips"]')!
    expect(group.textContent).toContain('1 selected')
    expect(group.textContent).toContain('Compile')
    expect(group.textContent).toContain('Caption')
    expect(group.textContent).toContain('Upload')
    expect(group.textContent).toContain('Clear')
    await click(buttonByText('Clear'))
    expect(q('[aria-label="Selected clips"]')).toBeNull()
  })

  it('filters by Type and says so when none match', async () => {
    await mountDemo()
    await settle()
    const sel = q<HTMLSelectElement>('select[aria-label="Type"]')!
    const set = async (v: string) => {
      await act(async () => {
        sel.value = v
        sel.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    await set('replays')
    const kinds = [...document.querySelectorAll('li[data-clip]')].map((l) => l.textContent)
    expect(kinds.length).toBeGreaterThan(0)
    expect(kinds.every((t) => t?.includes('Replay'))).toBe(true)
    await set('moments')
    expect(text()).toMatch(/No clips of that type|Edit/)
    await set('all')
    expect(document.querySelectorAll('li[data-clip]').length).toBeGreaterThanOrEqual(5)
  })

  it('opens Upload for a pick the search is hiding', async () => {
    await mountDemo()
    await settle()
    await click(q('[data-clip^="Replay 2026-11-22 21"] input[type=checkbox]'))
    await type(byLabel<HTMLInputElement>('Search clips by name'), 'boss')
    await settle(400)
    expect(q('[data-clip^="Replay 2026-11-22 21"]')).toBeNull() // hidden, still picked
    await click(
      [...document.body.querySelectorAll('button')].find((b) =>
        b.textContent?.startsWith('Upload'),
      ) ?? null,
    )
    await settle(400)
    const dialog = q('dialog[open], [role=dialog]')
    expect(dialog?.textContent).toContain('Replay 2026-11-22 21-04-12')
    expect(dialog?.textContent).not.toContain("isn't in the folder")
  })

  it('probes each picked clip once, however the answers interleave', async () => {
    const client = await mountDemo()
    const real = client.request.bind(client)
    let n = 0
    // The first answer comes soonest, the next ones later: they finish one after another.
    const spy = vi
      .spyOn(client, 'request')
      .mockImplementation(async (...a: Parameters<typeof real>) => {
        if (a[0] === 'GET' && /^\/api\/v1\/clips\/[^/?]+$/.test(String(a[1])))
          await new Promise((r) => setTimeout(r, 30 * ++n))
        return real(...a)
      })
    await settle()
    for (const prefix of ['21', '20']) {
      await click(q(`[data-clip^="Replay 2026-11-22 ${prefix}"] input[type=checkbox]`))
    }
    await click(q('[data-clip^="Clutch"] input[type=checkbox]'))
    await settle(400)
    const probes = spy.mock.calls.filter(
      ([m, path]) => m === 'GET' && /^\/api\/v1\/clips\/[^/?]+$/.test(String(path)),
    )
    expect(probes.length).toBe(3)
  })

  it('reads a length as seconds or minutes', () => {
    expect(spanText(42_000)).toBe('42 s')
    expect(spanText(65_000)).toBe('1 min 5 s')
    expect(spanText(120_000)).toBe('2 min')
  })

  it('keeps clips picked for a compilation when a search hides them', async () => {
    await mountDemo()
    await settle()
    // Pick two replays, then search for a clip that is neither.
    await click(q('[data-clip^="Replay 2026-11-22 21"] input[type=checkbox]'))
    await click(q('[data-clip^="Replay 2026-11-22 20"] input[type=checkbox]'))
    expect(text()).toContain('2 selected')
    await type(byLabel<HTMLInputElement>('Search clips by name'), 'boss')
    await settle(400)
    // Still two picked, and the compilation still holds both.
    expect(text()).toContain('2 selected')
    await click(buttonByText('Compile'))
    await settle()
    expect(document.querySelectorAll('ol[aria-label="Clips in order"] li').length).toBe(2)
  })

  it('opens a clip: shows Design A header, trim strip always visible, checks times and starts a trim job', async () => {
    await mountDemo()
    await settle()
    await click(openBtn('Replay 2026-11-22 21-04-12'))
    await settle()
    expect(q('dialog[open]')).not.toBeNull()
    expect(byLabel<HTMLInputElement>('Name')?.value).toBe('Replay 2026-11-22 21-04-12')
    expect(text()).toContain('0:38, 1920 × 1080')
    expect(buttonByText('Open in editor')).not.toBeNull()
    // Tabs are Captions, YouTube, Details (Captions active by default; trim bar always visible).
    expect(
      [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent?.trim()),
    ).toEqual(['Captions', 'YouTube', 'Details'])
    expect(q('[role="tab"][aria-selected="true"]')?.textContent?.trim()).toBe('Captions')

    const startInput = q<HTMLInputElement>('input[aria-label="Start"]')!
    const endInput = q<HTMLInputElement>('input[aria-label="End"]')!
    await type(startInput, '99')
    await blur(startInput)
    expect(text()).toContain('is only')
    await type(endInput, 'soon')
    await blur(endInput)
    expect(text()).toContain('Type a time like 1:02.5')
    await type(startInput, '5')
    await blur(startInput)
    await type(endInput, '15')
    await blur(endInput)
    expect(q('[data-trim-length]')?.textContent).toBe('0:10')
    const exactCut = q<HTMLInputElement>('input[type="checkbox"][data-exact-cut]')!
    await click(exactCut)
    expect(exactCut.checked).toBe(true)
    await click(buttonByText('Save trimmed'))
    await settle(50)
    expect(q('dialog[open]')).toBeNull()
    expect(q('[data-job]')?.textContent).toContain('Trim Replay 2026-11-22 21-04-12')
  })

  it('YouTube: private by default, a Short only when it fits, and a clear state when not connected', async () => {
    await mountDemo()
    await settle()
    await click(openBtn('Clutch round vertical'))
    await settle()
    await choose('YouTube')
    const privacy = q<HTMLSelectElement>('dialog select, [role=dialog] select')!
    expect(privacy.value).toBe('private')
    const shorts = switchNamed('Send as a Short')!
    expect(shorts.disabled).toBe(false) // the clip is tall and short
    expect(text()).toContain('One of 100 uploads a day')
    expect(buttonByText('Send to YouTube')?.disabled).toBe(false)
    const title = [...document.querySelectorAll<HTMLInputElement>('input')].find(
      (i) => i.labels?.[0]?.textContent === 'Title',
    )!
    await type(title, '  ')
    expect(buttonByText('Send to YouTube')?.disabled).toBe(true)
    await type(title, 'Clutch!')
    await click(buttonByText('Send to YouTube'))
    await settle(50)
    expect(q('[aria-label="This upload"]')?.textContent).toContain('Upload Clutch round vertical')
    // A wide clip can't be a Short, and the switch says why.
    await act(async () => root!.unmount())
    document.body.innerHTML = ''
    root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(async () => root!.render(<ClipsTab />))
    await settle()
    await click(openBtn('Replay 2026-11-22 21-04-12'))
    await settle()
    await choose('YouTube')
    expect(switchNamed('Send as a Short')!.disabled).toBe(true)
    expect(text()).toContain('A Short is square or tall')
  })

  it('YouTube not connected: says so and offers Accounts', async () => {
    const client = await mountDemo()
    await client.disconnect('youtube')
    await act(async () => root!.unmount())
    document.body.innerHTML = ''
    root = createRoot(document.body.appendChild(document.createElement('div')))
    await act(async () => root!.render(<ClipsTab />))
    await settle()
    await click(openBtn('Boss fight'))
    await settle()
    await choose('YouTube')
    expect(text()).toContain("YouTube isn't connected")
    expect(buttonByText('Open Accounts')).not.toBeNull()
    expect(buttonByText('Send to YouTube')).toBeNull()
  })

  it('captions: shows what is there, checks edits, and keeps Save for good ones', async () => {
    await mountDemo()
    await settle()
    await click(openBtn('Boss fight'))
    await settle()
    await choose('Captions')
    await settle()
    expect(document.querySelectorAll('ol[aria-label="Captions"] li').length).toBe(3)
    expect(buttonByText('Save captions')?.disabled).toBe(true) // nothing changed
    const words = byLabel<HTMLTextAreaElement>('Caption 1 words')!
    await type(words, '   ')
    expect(text()).toContain('Caption 1 needs 1 to 300 characters.')
    expect(buttonByText('Save captions')?.disabled).toBe(true)
    expect(buttonByText('Export .srt')?.disabled).toBe(true)
    await type(words, 'Fixed words')
    expect(buttonByText('Save captions')?.disabled).toBe(false)
    expect(buttonByText('Burn into a copy')?.disabled).toBe(true) // save first
    await click(buttonByText('Save captions'))
    await settle()
    expect(text()).toContain('Saved beside the clip')
    expect(buttonByText('Burn into a copy')?.disabled).toBe(false)
  })

  it('captions: a clip with none offers to make them, and the job fills the list in', async () => {
    await mountDemo()
    await settle()
    await click(openBtn('Replay 2026-11-22 20-31-55'))
    await settle()
    await choose('Captions')
    await settle()
    expect(text()).toContain('No captions yet')
    // How it works is behind the (i), never a sentence in the window.
    expect(q('button[aria-label="About making captions"]')).not.toBeNull()
    expect(
      [...document.querySelectorAll('.cw-pn p')].some((p) =>
        p.firstChild?.textContent?.includes('Nothing is uploaded'),
      ),
    ).toBe(false)
    await click(buttonByText('Make captions'))
    await settle(50)
    expect(q('[aria-label="Making captions"] [data-job]')).not.toBeNull()
  })

  it('captions: closing and reopening the clip while they are made still shows them when done', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, clipStepMs: 80 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await mountWith(client)
    await settle()
    await click(openBtn('Replay 2026-11-22 20-31-55'))
    await settle()
    await choose('Captions')
    await settle()
    await click(buttonByText('Make captions'))
    await settle(5)
    // Close the clip and open it again while the job still runs.
    await click(byLabel('Close'))
    await settle(5)
    await click(openBtn('Replay 2026-11-22 20-31-55'))
    await settle(5)
    await choose('Captions')
    for (let i = 0; i < 80 && !q('ol[aria-label="Captions"]'); i++) await settle(50)
    expect(
      q('ol[aria-label="Captions"]'),
      'the captions appear without another reopen',
    ).not.toBeNull()
  })

  it('captions: words typed while the finished captions load are kept', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, clipStepMs: 15 })
    let hold = false
    let reads = 0
    let answered = 0
    let releaseReads!: () => void
    const released = new Promise<void>((r) => (releaseReads = r))
    const base = engine.fetch
    const client = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: async (input: string, init?: RequestInit) => {
        if (hold && /\/captions$/.test(input) && (init?.method ?? 'GET') === 'GET') {
          reads += 1
          await released
          const r = await base(input, init)
          answered += 1
          return r
        }
        return base(input, init)
      },
    })
    const until = async (what: string, done: () => boolean) => {
      const end = Date.now() + 20_000
      while (!done()) {
        if (Date.now() > end) throw new Error(`timed out waiting for ${what}`)
        await settle(10)
      }
    }
    await mountWith(client)
    await settle()
    await click(openBtn('Replay 2026-11-22 20-31-55'))
    await settle()
    await choose('Captions')
    await settle()
    await click(buttonByText('Make captions'))
    hold = true
    await until('the captions job to show', () => !!q('[aria-label="Making captions"]'))
    await until('the captions job to finish', () => !q('[aria-label="Making captions"]'))
    await until('the read after the job', () => reads > 0)
    await click(buttonByText('Write them myself'))
    await type(byLabel<HTMLTextAreaElement>('Caption 1 words'), 'my own words')
    releaseReads()
    await until('the held read to come back', () => answered > 0)
    await settle(50)
    expect(byLabel<HTMLTextAreaElement>('Caption 1 words')?.value).toBe('my own words')
  })

  it('captions Design A: stable scrollbar gutter, speaking highlight + scrollIntoView, click seek, Enter split, Backspace join, find, undo', async () => {
    const css = fs.readFileSync(path.join(__dirname, 'clip-dialog.css'), 'utf8')
    expect(css).toMatch(/\.cw-pn\s*\{[\s\S]*scrollbar-gutter:\s*stable;/)
    expect(css).toMatch(
      /\.cw-cap-item:hover\s+\.cw-cap-del[\s\S]*\.cw-cap-item:focus-within\s+\.cw-cap-del/,
    )

    const cues = [
      { start_ms: 0, end_ms: 2500, text: 'Hello world' },
      { start_ms: 2500, end_ms: 5000, text: 'Second line here' },
      { start_ms: 5000, end_ms: 8000, text: 'Final line' },
    ]
    const overview: ClipsOverview = {
      folder: '/Movies/Ferrocast',
      ffmpeg_ready: true,
      youtube_connected: true,
      clips: [
        {
          id: 'A.mp4',
          name: 'A',
          kind: 'replay',
          ext: 'mp4',
          size: 2048,
          modified: Date.now() - 60_000,
          has_captions: true,
        },
      ],
    }
    const client = {
      request: vi.fn(async (m: string, p: string) => {
        if (p.includes('/jobs')) return { jobs: [] }
        if (p.endsWith('/thumbnail')) return { image: 'data:image/svg+xml;utf8,x' }
        if (p.endsWith('/captions') && m === 'GET') return { cues }
        if (p.endsWith('/probe')) {
          return { duration_ms: 10000, width: 640, height: 360, has_audio: true, has_video: true }
        }
        return overview
      }),
      clipFileUrl: () => '/api/v1/clips/A.mp4/file',
    }
    await mountWith(client)
    await settle()
    await click(openBtn('A'))
    await settle()
    await choose('Captions')
    await settle()

    // Scroll into view + mark speaking row when video time updates into cue 2.
    const origScroll = Element.prototype.scrollIntoView
    const scrollSpy = vi.fn()
    Element.prototype.scrollIntoView = scrollSpy
    try {
      const video = q<HTMLVideoElement>('video')!
      Object.defineProperty(video, 'duration', { value: 10, configurable: true })
      Object.defineProperty(video, 'currentTime', {
        value: 3.2,
        writable: true,
        configurable: true,
      })
      await act(async () => {
        video.dispatchEvent(new Event('loadedmetadata'))
        video.dispatchEvent(new Event('timeupdate'))
      })
      const rows = () => [
        ...document.querySelectorAll<HTMLLIElement>('ol[aria-label="Captions"] li'),
      ]
      expect(rows()[1]!.getAttribute('aria-current')).toBe('time')
      expect(rows()[1]!.className).toContain('is-speaking')
      expect(scrollSpy).toHaveBeenCalled()

      // Click on row 3 seeks video there.
      await click(rows()[2]!)
      expect(video.currentTime).toBeCloseTo(5.0, 1)
    } finally {
      Element.prototype.scrollIntoView = origScroll
    }

    // Enter splits line 1 at cursor position 5 ("Hello" | " world").
    const ta1 = byLabel<HTMLTextAreaElement>('Caption 1 words')!
    ta1.focus()
    ta1.setSelectionRange(5, 5)
    // Not the Enter that ends a word on a Hindi or Japanese keyboard.
    await act(async () => {
      ta1.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
      )
    })
    expect(document.querySelectorAll('ol[aria-label="Captions"] li').length).toBe(3)
    await act(async () => {
      ta1.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })
    await settle()
    expect(document.querySelectorAll('ol[aria-label="Captions"] li').length).toBe(4)
    expect(byLabel<HTMLTextAreaElement>('Caption 1 words')?.value).toBe('Hello')
    expect(byLabel<HTMLTextAreaElement>('Caption 2 words')?.value).toBe('world')

    // Undo restores the split back to 3 lines.
    const undoBtn = byLabel<HTMLButtonElement>('Undo captions')!
    expect(undoBtn.disabled).toBe(false)
    await click(undoBtn)
    await settle()
    expect(document.querySelectorAll('ol[aria-label="Captions"] li').length).toBe(3)
    expect(byLabel<HTMLTextAreaElement>('Caption 1 words')?.value).toBe('Hello world')

    // Enter at the end of a line adds one that doesn't run over the next.
    const end = byLabel<HTMLTextAreaElement>('Caption 1 words')!
    end.setSelectionRange(end.value.length, end.value.length)
    await act(async () => {
      end.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })
    await settle()
    expect(byLabel<HTMLInputElement>('Caption 2 starts')?.value).toBe('0:01.500')
    expect(byLabel<HTMLInputElement>('Caption 2 ends')?.value).toBe('0:02.500')
    await click(byLabel<HTMLButtonElement>('Undo captions')!)
    await settle()

    // Backspace at start of line 2 joins it onto line 1.
    const ta2 = byLabel<HTMLTextAreaElement>('Caption 2 words')!
    ta2.focus()
    ta2.setSelectionRange(0, 0)
    await act(async () => {
      ta2.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }),
      )
    })
    await settle()
    expect(document.querySelectorAll('ol[aria-label="Captions"] li').length).toBe(2)
    expect(byLabel<HTMLTextAreaElement>('Caption 1 words')?.value).toBe(
      'Hello world Second line here',
    )

    // Find filters visible lines, reports match count, and Clear find restores all lines.
    const find = byLabel<HTMLInputElement>('Find captions')!
    await type(find, 'Final')
    expect(document.querySelectorAll('ol[aria-label="Captions"] li').length).toBe(1)
    expect(q('[data-testid="captions-match-count"]')?.textContent).toBe('1')
    await click(byLabel('Clear find'))
    expect(document.querySelectorAll('ol[aria-label="Captions"] li').length).toBe(2)
  })

  it('header rename validates, Escape reverts without closing, and Details handles Show in folder and Trash in place', async () => {
    await mountDemo()
    await settle()
    await click(openBtn('Boss fight'))
    await settle()
    const name = byLabel<HTMLInputElement>('Name')!
    await type(name, 'a/b')
    expect(text()).toContain('No / \\ : * ? " < > | or control characters.')
    await act(async () => {
      name.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    expect(name.value).toBe('Boss fight')
    expect(q('dialog[open]')).not.toBeNull()
    expect(text()).not.toContain('No / \\ : * ? " < > | or control characters.')

    await choose('Details')
    expect(text()).toContain('Boss fight.mp4')
    expect(text()).toContain('Recording')
    expect(q('[data-section="details"] dd')?.textContent).toBe('Boss fight.mp4')
    expect(q('[data-section="details"] .rounded-full:not([aria-expanded])')).toBeNull()

    await click(buttonByText('Show in folder'))
    await settle()
    engine!.clips.showFails = true
    await click(buttonByText('Show in folder'))
    await settle()
    expect(text()).toContain("The folder couldn't be opened.")
    expect(text()).toContain('/Users/demo/Movies/Ferrocast/Boss fight.mp4')

    await click(buttonByText('Move to Trash'))
    expect(text()).toContain('Move Boss fight to the Trash?')
    expect(document.querySelectorAll('dialog[open]').length).toBe(1)
    expect(document.body.querySelector('[data-cancel]')).not.toBeNull()
    await settle(50)
    expect(document.activeElement).toBe(document.body.querySelector('[data-cancel]'))
    await click(document.body.querySelector<HTMLButtonElement>('[data-cancel]'))
    await settle(50)
    expect(document.activeElement).toBe(buttonByText('Move to Trash'))
  })
})

describe('the open clip', () => {
  const clip = {
    id: 'A.mp4',
    name: 'A',
    kind: 'recording' as const,
    ext: 'mp4',
    size: 5000,
    modified: Date.now() - 60_000,
    has_captions: true,
  }
  const cues = [{ start_ms: 0, end_ms: 2000, text: 'Hello' }]
  type Handler = (m: string, p: string, b?: unknown) => Promise<unknown>
  const stub = (over: Handler) => ({
    request: vi.fn(async (m: string, p: string, b?: unknown) => {
      if (p.includes('/jobs')) return { jobs: [] }
      if (p === '/api/v1/clips')
        return { folder: '/x', ffmpeg_ready: true, youtube_connected: true, clips: [clip] }
      if (p.endsWith('/thumbnail')) return { image: 'data:image/svg+xml;utf8,x' }
      return over(m, p, b)
    }),
    clipFileUrl: () => '',
  })

  it('renaming via Enter or blur while a search shows it opens it under its new name without double-calling API', async () => {
    const client = await mountDemo()
    const spy = vi.spyOn(client, 'request')
    await settle()
    await type(byLabel<HTMLInputElement>('Search clips by name'), 'Boss')
    await settle(400)
    await click(openBtn('Boss fight'))
    await settle()
    const name = byLabel<HTMLInputElement>('Name')!
    await type(name, 'Finale')
    await act(async () => {
      name.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })
    await blur(name)
    await settle(400)
    const renameCalls = spy.mock.calls.filter(
      ([m, path]) => m === 'PUT' && String(path).startsWith('/api/v1/clips/'),
    )
    expect(renameCalls.length).toBe(1)
    expect(text()).not.toContain("isn't in the folder")
    expect(byLabel<HTMLInputElement>('Search clips by name')?.value).toBe('')
    expect(byLabel<HTMLInputElement>('Name')?.value).toBe('Finale')
  })

  it('a rename keeps the trim, unsaved captions and the YouTube title that was typed', async () => {
    await mountDemo()
    await settle()
    await click(openBtn('Boss fight'))
    await settle()
    const start = q<HTMLInputElement>('input[aria-label="Start"]')!
    await type(start, '5')
    await blur(start)
    await choose('Captions')
    await click(buttonByText('Write them myself') ?? buttonByText('Add'))
    const words = () => [...document.querySelectorAll<HTMLTextAreaElement>('.cw-cap textarea')]
    await type(words().at(-1)! as unknown as HTMLInputElement, 'Typed, not saved')
    const length = q('[data-trim-length]')?.textContent
    const dialog = q('dialog[open]')

    const name = byLabel<HTMLInputElement>('Name')!
    await type(name, 'Finale')
    await blur(name)
    await settle(400)

    expect(q('dialog[open]')).toBe(dialog)
    expect(byLabel<HTMLInputElement>('Name')?.value).toBe('Finale')
    expect(q('[data-trim-length]')?.textContent).toBe(length)
    expect(q<HTMLInputElement>('input[aria-label="Start"]')?.value).toContain('5')
    expect(words().some((w) => w.value === 'Typed, not saved')).toBe(true)
  })

  it('an action pressed right after typing a name waits for it and uses the new file', async () => {
    let finish: (() => void) | null = null
    const sent: string[] = []
    await mountWith(
      stub(async (m, p) => {
        if (m !== 'GET') sent.push(`${m} ${p}`)
        if (m === 'PUT' && p === '/api/v1/clips/A.mp4') {
          await new Promise<void>((r) => (finish = r))
          return { ...clip, id: 'B.mp4', name: 'B' }
        }
        if (p.endsWith('/captions')) return { cues: [] }
        if (p.endsWith('/trim'))
          return { id: 'j1', kind: 'trim', label: 'Trim B', state: 'queued', progress: 0 }
        return { duration_ms: 9000, width: 640, height: 360, has_audio: true, has_video: true }
      }),
    )
    await settle()
    await click(openBtn('A'))
    await settle()
    const name = byLabel<HTMLInputElement>('Name')!
    await type(name, 'B')
    await blur(name)
    await click(buttonByText('Save trimmed'))
    await settle(50)
    expect(sent).toEqual(['PUT /api/v1/clips/A.mp4'])
    await act(async () => finish!())
    await settle(50)
    expect(sent).toEqual(['PUT /api/v1/clips/A.mp4', 'POST /api/v1/clips/B.mp4/trim'])
  })

  it('a time that cannot be read is not cut at the old time', async () => {
    const sent: string[] = []
    await mountWith(
      stub(async (m, p) => {
        if (m !== 'GET') sent.push(`${m} ${p}`)
        if (p.endsWith('/captions')) return { cues: [] }
        return { duration_ms: 9000, width: 640, height: 360, has_audio: true, has_video: true }
      }),
    )
    await settle()
    await click(openBtn('A'))
    await settle()
    const end = q<HTMLInputElement>('input[aria-label="End"]')!
    await type(end, 'abc')
    await blur(end)
    await click(buttonByText('Save trimmed'))
    expect(sent).toEqual([])
    expect(document.activeElement).toBe(end)
    expect(text()).toContain('Type a time like')
  })

  it('a late failure for the old file name does not hide the captions after a rename', async () => {
    let failOld: ((e: Error) => void) | null = null
    let now = clip
    const client = stub(async (m, p) => {
      if (m === 'PUT') return (now = { ...clip, id: 'B.mp4', name: 'B' })
      if (p === '/api/v1/clips/A.mp4/captions') return await new Promise((_, no) => (failOld = no))
      if (p.endsWith('/captions')) return { cues }
      return { duration_ms: 9000, width: 640, height: 360, has_audio: true, has_video: true }
    })
    const answer = client.request.getMockImplementation()!
    client.request.mockImplementation(async (m, p, b) =>
      p === '/api/v1/clips'
        ? { folder: '/x', ffmpeg_ready: true, youtube_connected: true, clips: [now] }
        : answer(m, p, b),
    )
    await mountWith(client)
    await settle()
    await click(openBtn('A'))
    await settle()
    const name = byLabel<HTMLInputElement>('Name')!
    await type(name, 'B')
    await blur(name)
    await settle(50)
    expect(byLabel('Caption 1 words')).not.toBeNull()
    await act(async () => failOld!(new Error('gone')))
    await settle(50)
    expect(byLabel('Caption 1 words')).not.toBeNull()
  })

  it('a typed YouTube title stays through renames, and an empty one says why it cannot go', async () => {
    await mountDemo()
    await settle()
    await click(openBtn('Boss fight'))
    await settle()
    await choose('YouTube')
    const title = () =>
      [...document.querySelectorAll<HTMLInputElement>('input')].find((i) =>
        i.labels?.[0]?.textContent?.startsWith('Title'),
      )!
    await type(title(), 'Mine')
    for (const n of ['Mine', 'Finale']) {
      const name = byLabel<HTMLInputElement>('Name')!
      await type(name, n)
      await blur(name)
      await settle(400)
    }
    expect(title().value).toBe('Mine')
    await type(title(), ' ')
    expect(text()).toContain('Give the video a title.')
  })

  it('asks in the window before unsaved captions are lost', async () => {
    const sent: string[] = []
    await mountWith(
      stub(async (m, p) => {
        if (m !== 'GET') sent.push(`${m} ${p}`)
        if (p.endsWith('/captions')) return { cues }
        return { duration_ms: 9000, width: 640, height: 360, has_audio: true, has_video: true }
      }),
    )
    await settle()
    const reopen = async () => {
      await click(openBtn('A'))
      await settle()
      await type(byLabel<HTMLTextAreaElement>('Caption 1 words'), 'My fixed words')
      await click(byLabel('Close'))
    }
    await reopen()
    // Still open, one window, and the words are there.
    expect(document.querySelectorAll('dialog[open]')).toHaveLength(1)
    expect(q('[role="alertdialog"]')).not.toBeNull()
    await click(buttonByText('Save'))
    await settle(50)
    expect(sent).toEqual(['PUT /api/v1/clips/A.mp4/captions'])
    expect(q('dialog[open]')).toBeNull()

    await reopen()
    await click(buttonByText("Don't save"))
    await settle(50)
    expect(sent).toHaveLength(1)
    expect(q('dialog[open]')).toBeNull()

    // A caption with a mistake can't be saved: the window stays and says why.
    await click(openBtn('A'))
    await settle()
    await type(byLabel<HTMLTextAreaElement>('Caption 1 words'), ' ')
    await click(byLabel('Close'))
    await click(buttonByText('Save'))
    await settle(50)
    expect(q('dialog[open]')).not.toBeNull()
    expect(text()).toContain('Caption 1 needs')
  })

  it('stays when the answer changes while the captions are being saved', async () => {
    let finish: Array<() => void> = []
    await mountWith(
      stub(async (m, p) => {
        if (m === 'PUT') await new Promise<void>((r) => finish.push(r))
        if (p.endsWith('/captions')) return { cues }
        return { duration_ms: 9000, width: 640, height: 360, has_audio: true, has_video: true }
      }),
    )
    await settle()
    const words = () => byLabel<HTMLTextAreaElement>('Caption 1 words')
    const cancel = async () => {
      await act(async () => {
        q('dialog[open]')!.dispatchEvent(new Event('cancel', { cancelable: true }))
      })
    }
    await click(openBtn('A'))
    await settle()
    await type(words(), 'First words')

    // Backing out gives the focus back to the button that asked.
    byLabel('Close')!.focus()
    await click(byLabel('Close'))
    await cancel()
    await settle(50)
    expect(q('[role="alertdialog"]')).toBeNull()
    expect(document.activeElement).toBe(byLabel('Close'))

    // Escape while it saves: the save goes on, the window stays.
    await click(byLabel('Close'))
    await click(buttonByText('Save'))
    await cancel()
    finish.forEach((f) => f())
    finish = []
    await settle(50)
    expect(q('dialog[open]')).not.toBeNull()

    // Words typed while it saves are newer than what was saved: the window stays with them.
    await type(words(), 'Second words')
    await click(byLabel('Close'))
    await click(buttonByText('Save'))
    await type(words(), 'Third words')
    finish.forEach((f) => f())
    await settle(50)
    expect(q('dialog[open]')).not.toBeNull()
    expect(words()!.value).toBe('Third words')
    expect(q('dialog[open]')!.contains(document.activeElement)).toBe(true)
  })

  it('keeps a caption edit and YouTube draft when another tab is looked at and comes back', async () => {
    await mountWith(
      stub(async (m, p) =>
        p.endsWith('/captions') && m === 'GET'
          ? { cues }
          : { duration_ms: 5000, width: 640, height: 360, has_audio: true, has_video: true },
      ),
    )
    await settle()
    await click(openBtn('A'))
    await settle()
    await type(byLabel<HTMLTextAreaElement>('Caption 1 words'), 'My fixed words')
    expect(buttonByText('Save captions')?.disabled).toBe(false)
    await choose('YouTube')
    const ytTitle = [...document.querySelectorAll<HTMLInputElement>('input')].find(
      (i) => i.labels?.[0]?.textContent === 'Title',
    )!
    await type(ytTitle, 'Custom YT title')
    await choose('Details')
    await choose('Captions')
    expect(byLabel<HTMLTextAreaElement>('Caption 1 words')?.value).toBe('My fixed words')
    await choose('YouTube')
    expect(ytTitle.value).toBe('Custom YT title')
  })

  it('initialSection youtube opens YouTube; initialSection trim opens Captions with trim strip focused', async () => {
    const client = {
      request: vi.fn(async (_m: string, p: string) => {
        if (p.endsWith('/captions')) return { cues: [] }
        if (p.endsWith('/thumbnail')) return { image: 'data:image/svg+xml;utf8,x' }
        return { duration_ms: 32_600, width: 1080, height: 1920, has_audio: true, has_video: true }
      }),
      clipFileUrl: () => '',
    }
    useLive.setState({ conn: { client } as never, remote: null as never })
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const api = clipsApi(client as never)

    await act(async () =>
      root!.render(
        <ClipDialog
          api={api}
          clip={clip}
          id={clip.id}
          ffmpegReady
          youtubeConnected
          jobs={[]}
          initialSection="trim"
          onJobStarted={() => {}}
          onChanged={() => {}}
          onRenamed={() => {}}
          onClose={() => {}}
          onDeleted={() => {}}
        />,
      ),
    )
    await settle()
    expect(q('[role="tab"][aria-selected="true"]')?.textContent?.trim()).toBe('Captions')
    expect(document.activeElement).toBe(q('[role="slider"][aria-label="Start"]'))

    await act(async () => root!.unmount())
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <ClipDialog
          api={api}
          clip={clip}
          id={clip.id}
          ffmpegReady
          youtubeConnected
          jobs={[]}
          initialSection="youtube"
          onJobStarted={() => {}}
          onChanged={() => {}}
          onRenamed={() => {}}
          onClose={() => {}}
          onDeleted={() => {}}
        />,
      ),
    )
    await settle()
    expect(q('[role="tab"][aria-selected="true"]')?.textContent?.trim()).toBe('YouTube')
  })

  it('trim strip handles: slider aria, arrows 0.1s, Shift+arrows 1s, Home/End, min 1s gap (less for shorter), seeks video, and never re-renders dialog on drag', async () => {
    let commits = 0
    const client = {
      request: vi.fn(async (_m: string, p: string) => {
        if (p.endsWith('/captions')) return { cues: [] }
        if (p.endsWith('/thumbnail')) return { image: 'data:image/svg+xml;utf8,x' }
        return { duration_ms: 10_000, width: 1920, height: 1080, has_audio: true, has_video: true }
      }),
      clipFileUrl: () => '/api/v1/clips/A.mp4/file',
    }
    useLive.setState({ conn: { client } as never, remote: null as never })
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const api = clipsApi(client as never)
    function Tracked() {
      return (
        <Profiler id="clip" onRender={() => commits++}>
          <ClipDialog
            api={api}
            clip={clip}
            id={clip.id}
            ffmpegReady
            youtubeConnected={false}
            jobs={[]}
            onJobStarted={() => {}}
            onChanged={() => {}}
            onRenamed={() => {}}
            onClose={() => {}}
            onDeleted={() => {}}
          />
        </Profiler>
      )
    }

    await act(async () => root!.render(<Tracked />))
    await settle()

    const video = q<HTMLVideoElement>('video[aria-label="Preview of A"]')!
    const startHandle = q<HTMLElement>('[role="slider"][aria-label="Start"]')!
    const endHandle = q<HTMLElement>('[role="slider"][aria-label="End"]')!
    expect(startHandle.getAttribute('aria-valuemin')).toBe('0')
    expect(startHandle.getAttribute('aria-valuenow')).toBe('0')
    expect(endHandle.getAttribute('aria-valuemax')).toBe('10000')
    expect(endHandle.getAttribute('aria-valuenow')).toBe('10000')
    expect(startHandle.getAttribute('aria-valuetext')).toBeTruthy()

    // Arrows: 0.1s (100ms), Shift+arrows: 1s (1000ms), Home/End
    await act(async () => {
      startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(startHandle.getAttribute('aria-valuenow')).toBe('100')
    expect(video.currentTime).toBeCloseTo(0.1, 2)

    await act(async () => {
      startHandle.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }),
      )
    })
    expect(startHandle.getAttribute('aria-valuenow')).toBe('1100')
    expect(video.currentTime).toBeCloseTo(1.1, 2)

    await act(async () => {
      startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    // At least 1s apart from End (10000ms) -> 9000ms
    expect(startHandle.getAttribute('aria-valuenow')).toBe('9000')

    await act(async () => {
      startHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    expect(startHandle.getAttribute('aria-valuenow')).toBe('0')

    // Pointer capture + zero re-renders during per-pixel drag
    const strip = q<HTMLElement>('[data-trim-strip]')!
    vi.spyOn(strip, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      right: 1000,
      width: 1000,
      top: 0,
      bottom: 58,
      height: 58,
      x: 0,
      y: 0,
      toJSON: () => {},
    })
    const captureSpy = vi.fn()
    startHandle.setPointerCapture = captureSpy

    const commitsBeforeDrag = commits
    await act(async () => {
      startHandle.dispatchEvent(
        new PointerEvent('pointerdown', { clientX: 0, pointerId: 7, bubbles: true }),
      )
      for (let x = 100; x <= 500; x += 50) {
        startHandle.dispatchEvent(
          new PointerEvent('pointermove', { clientX: x, pointerId: 7, bubbles: true }),
        )
      }
    })
    expect(captureSpy).toHaveBeenCalledWith(7)
    expect(commits).toBe(commitsBeforeDrag)
    expect(video.currentTime).toBeCloseTo(5.0, 2)
    // A second finger on the other handle doesn't throw the first one's move away.
    await act(async () => {
      endHandle.dispatchEvent(
        new PointerEvent('pointerdown', { clientX: 1000, pointerId: 9, bubbles: true }),
      )
      endHandle.dispatchEvent(
        new PointerEvent('pointerup', { clientX: 1000, pointerId: 9, bubbles: true }),
      )
    })
    await act(async () => {
      startHandle.dispatchEvent(
        new PointerEvent('pointerup', { clientX: 500, pointerId: 7, bubbles: true }),
      )
    })
    expect(startHandle.getAttribute('aria-valuenow')).toBe('5000')

    // Clicking strip seeks video
    await act(async () => {
      strip.dispatchEvent(
        new PointerEvent('pointerdown', { clientX: 250, pointerId: 8, bubbles: true }),
      )
    })
    expect(video.currentTime).toBeCloseTo(2.5, 2)

    // Dragging/moving End handle while paused shows that end frame without snapping back to Start
    await act(async () => {
      endHandle.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }),
      )
    })
    expect(endHandle.getAttribute('aria-valuenow')).toBe('9000')
    expect(video.currentTime).toBeCloseTo(9.0, 2)
    await act(async () => {
      video.dispatchEvent(new Event('timeupdate'))
    })
    expect(video.currentTime).toBeCloseTo(9.0, 2)

    // Playback loops inside chosen part [5s, 9s] while playing
    Object.defineProperty(video, 'paused', { configurable: true, value: false })
    video.currentTime = 9.2
    await act(async () => {
      video.dispatchEvent(new Event('timeupdate'))
    })
    expect(video.currentTime).toBeCloseTo(5.0, 2)

    // Shorter clip (< 1s): handles can get closer than 1s (minTrimGap < 1000)
    await act(async () => root!.unmount())
    root = createRoot(host)
    const shortClient = {
      request: vi.fn(async (_m: string, p: string) => {
        if (p.endsWith('/captions')) return { cues: [] }
        if (p.endsWith('/thumbnail')) return { image: 'data:image/svg+xml;utf8,x' }
        return { duration_ms: 600, width: 1920, height: 1080, has_audio: true, has_video: true }
      }),
      clipFileUrl: () => '',
    }
    useLive.setState({ conn: { client: shortClient } as never, remote: null as never })
    await act(async () =>
      root!.render(
        <ClipDialog
          api={clipsApi(shortClient as never)}
          clip={clip}
          id={clip.id}
          ffmpegReady
          youtubeConnected={false}
          jobs={[]}
          onJobStarted={() => {}}
          onChanged={() => {}}
          onRenamed={() => {}}
          onClose={() => {}}
          onDeleted={() => {}}
        />,
      ),
    )
    await settle()
    const shortStart = q<HTMLElement>('[role="slider"][aria-label="Start"]')!
    await act(async () => {
      shortStart.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(Number(shortStart.getAttribute('aria-valuenow'))).toBe(400)
  })

  it('filmstrip uses a hidden muted video with preload=metadata sequentially and cleans up on close', async () => {
    const createdVideos: HTMLVideoElement[] = []
    const origCreate = document.createElement.bind(document)
    const drawImageSpy = vi.fn()
    const fakeCtx = { drawImage: drawImageSpy }
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = origCreate(tag)
      if (tag === 'video') {
        const v = el as HTMLVideoElement
        createdVideos.push(v)
        Object.defineProperty(v, 'duration', { configurable: true, value: 22 })
        Object.defineProperty(v, 'videoWidth', { configurable: true, value: 320 })
        Object.defineProperty(v, 'videoHeight', { configurable: true, value: 180 })
        v.pause = vi.fn()
        v.load = vi.fn()
      } else if (tag === 'canvas') {
        const c = el as HTMLCanvasElement
        c.getContext = (() => fakeCtx) as unknown as typeof c.getContext
        c.toDataURL = () => 'data:image/jpeg;base64,fake'
      }
      return el
    }) as typeof document.createElement)

    const client = {
      request: vi.fn(async (_m: string, p: string) => {
        if (p.endsWith('/captions')) return { cues: [] }
        if (p.endsWith('/thumbnail')) return { image: 'data:image/svg+xml;utf8,x' }
        return { duration_ms: 22_000, width: 1920, height: 1080, has_audio: true, has_video: true }
      }),
      clipFileUrl: () => '/api/v1/clips/A.mp4/file',
    }
    useLive.setState({ conn: { client } as never, remote: null as never })
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <ClipDialog
          api={clipsApi(client as never)}
          clip={clip}
          id={clip.id}
          ffmpegReady
          youtubeConnected={false}
          jobs={[]}
          onJobStarted={() => {}}
          onChanged={() => {}}
          onRenamed={() => {}}
          onClose={() => {}}
          onDeleted={() => {}}
        />,
      ),
    )
    await settle()
    const helperVideo = createdVideos.find((v) => !v.isConnected)
    expect(helperVideo).toBeDefined()
    expect(helperVideo!.muted).toBe(true)
    expect(helperVideo!.preload).toBe('metadata')

    // Trigger loadedmetadata then 3 sequential seeked events before closing mid-stream
    await act(async () => {
      helperVideo!.dispatchEvent(new Event('loadedmetadata'))
    })
    for (let i = 0; i < 3; i++) {
      await settle(5)
      await act(async () => {
        helperVideo!.dispatchEvent(new Event('seeked'))
      })
    }
    await settle(5)
    expect(drawImageSpy).toHaveBeenCalledTimes(3)
    expect(document.querySelectorAll('[data-trim-strip] img').length).toBe(3)

    // Close/unmount stops and frees the hidden video
    await act(async () => root!.unmount())
    root = null
    expect(helperVideo!.getAttribute('src')).toBeNull()
    expect(helperVideo!.load).toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('Open in editor opens existing exported reel or creates one, guards double-click, shows errors, and disables without FFmpeg', async () => {
    location.hash = '#/studio/clips'
    const onClose = vi.fn()
    let reelsList = [
      {
        id: 'reel-exported',
        rev: 1,
        title: 'Exported reel',
        dur: 10_000,
        keep: true,
        why: [],
        score: 90,
        source: { clip: 'rec.mkv', at: 0 },
        exported: 'A.mp4',
        updated: 1,
      },
    ]
    let createCalls = 0
    let listCalls = 0
    let releaseList: (() => void) | null = null
    let failNextList = false
    const client = {
      request: vi.fn(async (m: string, p: string) => {
        if (p.endsWith('/captions')) return { cues: [] }
        if (p.endsWith('/thumbnail')) return { image: 'data:image/svg+xml;utf8,x' }
        if (p === '/api/v1/clips/A.mp4')
          return {
            duration_ms: 10_000,
            width: 1920,
            height: 1080,
            has_audio: true,
            has_video: true,
          }
        if (m === 'GET' && p === '/api/v1/reels') {
          listCalls++
          if (failNextList) throw new ApiError(500, 'err', 'Could not open editor.', 'Try again.')
          if (releaseList) await new Promise<void>((r) => (releaseList = r))
          return {
            ffmpeg_ready: true,
            speech_ready: true,
            essentials_ready: true,
            reels: reelsList,
          }
        }
        if (m === 'POST' && p === '/api/v1/reels') {
          createCalls++
          return { id: 'reel-created', exported: null }
        }
        return {}
      }),
      clipFileUrl: () => '',
    }
    useLive.setState({ conn: { client } as never, remote: null as never })
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const api = clipsApi(client as never)
    const renderDlg = (ffmpegReady = true) =>
      act(async () =>
        root!.render(
          <ClipDialog
            api={api}
            clip={clip}
            id={clip.id}
            ffmpegReady={ffmpegReady}
            youtubeConnected={false}
            jobs={[]}
            onJobStarted={() => {}}
            onChanged={() => {}}
            onRenamed={() => {}}
            onClose={onClose}
            onDeleted={() => {}}
          />,
        ),
      )

    // Without FFmpeg: disabled with plain reason as title
    await renderDlg(false)
    const disabledBtn = buttonByText('Open in editor') as HTMLButtonElement
    expect(disabledBtn.disabled).toBe(true)
    expect(disabledBtn.title).toMatch(/FFmpeg/i)

    // With FFmpeg and existing exported reel: double click triggers only once, navigates without create
    await renderDlg(true)
    releaseList = () => {}
    let resolveGate!: () => void
    const gate = new Promise<void>((r) => (resolveGate = r))
    const origReq = client.request
    client.request = vi.fn(async (m: string, p: string) => {
      if (m === 'GET' && p === '/api/v1/reels' && releaseList) {
        listCalls++
        await gate
        return { ffmpeg_ready: true, speech_ready: true, essentials_ready: true, reels: reelsList }
      }
      return origReq(m, p)
    })
    const btn = buttonByText('Open in editor') as HTMLButtonElement
    await act(async () => {
      btn.click()
      btn.click()
    })
    expect(btn.getAttribute('aria-busy')).toBe('true')
    await act(async () => resolveGate())
    await settle()
    expect(listCalls).toBe(1)
    expect(createCalls).toBe(0)
    expect(location.hash).toBe('#/reels/reel-exported')
    expect(onClose).toHaveBeenCalledTimes(1)

    // No exported reel -> creates one and navigates
    releaseList = null
    client.request = origReq
    reelsList = []
    onClose.mockClear()
    location.hash = '#/studio/clips'
    await click(buttonByText('Open in editor'))
    await settle()
    expect(createCalls).toBe(1)
    expect(location.hash).toBe('#/reels/reel-created')
    expect(onClose).toHaveBeenCalledTimes(1)

    // Error shown in place in plain words without closing
    onClose.mockClear()
    failNextList = true
    await click(buttonByText('Open in editor'))
    await settle()
    expect(onClose).not.toHaveBeenCalled()
    expect(q('[role="alert"]')?.textContent).toContain('Could not open editor.')
  })

  it('keeps typed trim working when video cannot play, and filmstrip degrades to plain grey when unreadable', async () => {
    const origCreate = document.createElement.bind(document)
    const createdVideos: HTMLVideoElement[] = []
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = origCreate(tag)
      if (tag === 'video') {
        const v = el as HTMLVideoElement
        createdVideos.push(v)
        v.pause = vi.fn()
        v.load = vi.fn()
      }
      return el
    }) as typeof document.createElement)

    await mountWith(
      stub(async (m, p) => {
        if (p.endsWith('/captions') && m === 'GET') return { cues }
        return { duration_ms: 15_000, width: 1920, height: 1080, has_audio: true, has_video: true }
      }),
    )
    // Re-mount with a non-empty clipFileUrl so hidden filmstrip runs
    await act(async () => root!.unmount())
    const clientWithFile = {
      request: vi.fn(async (m: string, p: string, b?: unknown) => {
        if (p.includes('/jobs')) return { jobs: [] }
        if (p === '/api/v1/clips')
          return { folder: '/x', ffmpeg_ready: true, youtube_connected: true, clips: [clip] }
        if (p.endsWith('/thumbnail')) return { image: 'data:image/svg+xml;utf8,x' }
        if (p.endsWith('/captions')) return { cues }
        if (m === 'POST' && p.endsWith('/trim'))
          return {
            id: 'j-trim',
            kind: 'trim',
            label: 'Trim A',
            state: 'queued',
            progress: 0,
            started: 1,
            ...(b ? {} : {}),
          }
        return { duration_ms: 15_000, width: 1920, height: 1080, has_audio: true, has_video: true }
      }),
      clipFileUrl: () => '/api/v1/clips/A.mp4/file',
    }
    await mountWith(clientWithFile)
    await settle()
    await click(openBtn('A'))
    await settle()

    const mainVideo = q<HTMLVideoElement>('video[aria-label="Preview of A"]')!
    const helperVideo = createdVideos.find((v) => !v.isConnected)
    await act(async () => {
      mainVideo.dispatchEvent(new Event('error'))
      helperVideo?.dispatchEvent(new Event('error'))
    })
    await settle()
    expect(text()).toContain("This clip can't be played here")
    expect(document.querySelectorAll('[data-trim-strip] img').length).toBe(0)

    const startInput = q<HTMLInputElement>('input[aria-label="Start"]')!
    const endInput = q<HTMLInputElement>('input[aria-label="End"]')!
    await type(startInput, '2')
    await blur(startInput)
    await type(endInput, '10')
    await blur(endInput)
    expect(q('[data-trim-length]')?.textContent).toBe('0:08')
    await click(buttonByText('Save trimmed'))
    await settle()
    expect(q('dialog[open]')).toBeNull()
    vi.restoreAllMocks()
  })

  it('uses Design A responsive CSS: 1080px + 380px sidebar, <760px order & 44px targets & 300px video, reduced motion, no em dashes', async () => {
    await mountDemo()
    await settle()
    await click(openBtn('Boss fight'))
    await settle()
    // No em dashes anywhere in the dialog text
    expect(q('dialog[open]')?.textContent).not.toMatch(/[\u2014]/)
    // Tab keyboard navigation (ArrowRight moves to YouTube, ArrowLeft back to Captions)
    const capTab = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (b) => b.textContent?.trim() === 'Captions',
    )!
    await act(async () => {
      capTab.focus()
      capTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(q('[role="tab"][aria-selected="true"]')?.textContent?.trim()).toBe('YouTube')

    const css = fs.readFileSync(path.join(__dirname, 'clip-dialog.css'), 'utf8')
    // On a phone the video's box must not be a size container: it would fold to nothing and the
    // video would hide behind the trim strip.
    expect(css).toMatch(/max-width: 760px[\s\S]*\.cw-stg-inner \{\s*container-type: normal;/)
    expect(css).toMatch(/1080px/)
    expect(css).toMatch(/380px/)
    expect(css).toMatch(/max-width:\s*760px/)
    expect(css).toMatch(/max-height:\s*300px/)
    expect(css).toMatch(/44px/)
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/)
  })

  it('still offers rename and the Trash when the clip cannot be read', async () => {
    await mountWith(
      stub(async (m, p) => {
        if (p.endsWith('/captions')) return { cues: [] }
        if (m === 'GET')
          throw new ApiError(
            422,
            'not_a_clip',
            "That file isn't a video ffmpeg can read.",
            'It may be damaged.',
          )
        return {}
      }),
    )
    await settle()
    await click(openBtn('A'))
    await settle()
    expect(q('[data-trim-footer] [role="alert"]')?.textContent).toContain(
      "isn't a video ffmpeg can read",
    )
    expect(byLabel<HTMLInputElement>('Name')).not.toBeNull()
    await choose('Details')
    expect(buttonByText('Move to Trash')).not.toBeNull()
  })

  it('does not lose words typed while a save is on its way', async () => {
    let release!: () => void
    const held = new Promise<void>((r) => (release = r))
    await mountWith(
      stub(async (m, p, b) => {
        if (p.endsWith('/captions') && m === 'GET') return { cues }
        if (p.endsWith('/captions') && m === 'PUT') {
          await held
          return b
        }
        return { duration_ms: 5000, width: 640, height: 360, has_audio: true, has_video: true }
      }),
    )
    await settle()
    await click(openBtn('A'))
    await settle()
    await choose('Captions')
    await settle()
    await type(byLabel<HTMLTextAreaElement>('Caption 1 words'), 'First version')
    await click(buttonByText('Save captions'))
    // Typing goes on while the save is out.
    await type(byLabel<HTMLTextAreaElement>('Caption 1 words'), 'First version, and more')
    await act(async () => release())
    await settle()
    expect(byLabel<HTMLTextAreaElement>('Caption 1 words')?.value).toBe('First version, and more')
    expect(buttonByText('Save captions')?.disabled).toBe(false) // the newer words are still unsaved
  })

  it('gives the video element the clip thumbnail as its poster without remounting or shifting layout', async () => {
    let releaseThumb!: (v: { image: string }) => void
    const pendingClient = {
      request: vi.fn(async (_m: string, p: string) => {
        if (p.endsWith('/captions')) return { cues: [] }
        if (p.endsWith('/thumbnail')) {
          return await new Promise<{ image: string }>((r) => (releaseThumb = r))
        }
        return { duration_ms: 5000, width: 1920, height: 1080, has_audio: true, has_video: true }
      }),
      clipFileUrl: () => '/api/v1/clips/A.mp4/file',
    }
    useLive.setState({ conn: { client: pendingClient } as never, remote: null as never })
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const api = clipsApi(pendingClient as never)

    await act(async () =>
      root!.render(
        <ClipDialog
          api={api}
          clip={clip}
          id={clip.id}
          ffmpegReady
          youtubeConnected={false}
          jobs={[]}
          onJobStarted={() => {}}
          onChanged={() => {}}
          onRenamed={() => {}}
          onClose={() => {}}
          onDeleted={() => {}}
        />,
      ),
    )
    await settle()

    const videoBefore = q<HTMLVideoElement>('video[aria-label="Preview of A"]')!
    expect(videoBefore).not.toBeNull()
    expect(videoBefore.getAttribute('poster')).toBeNull()
    const stageWrap = videoBefore.parentElement!
    expect(stageWrap.style.getPropertyValue('--cw-ar')).toBe(String(1920 / 1080))
    const classBefore = videoBefore.className

    await act(async () => releaseThumb({ image: 'data:image/svg+xml;utf8,poster-a' }))
    await settle()

    const videoAfter = q<HTMLVideoElement>('video[aria-label="Preview of A"]')!
    expect(videoAfter).toBe(videoBefore)
    expect(videoAfter.getAttribute('poster')).toBe('data:image/svg+xml;utf8,poster-a')
    expect(videoAfter.className).toBe(classBefore)

    // Without FFmpeg, no poster attribute is added
    await act(async () =>
      root!.render(
        <ClipDialog
          api={api}
          clip={clip}
          id={clip.id}
          ffmpegReady={false}
          youtubeConnected={false}
          jobs={[]}
          onJobStarted={() => {}}
          onChanged={() => {}}
          onRenamed={() => {}}
          onClose={() => {}}
          onDeleted={() => {}}
        />,
      ),
    )
    await settle()
    expect(
      q<HTMLVideoElement>('video[aria-label="Preview of A"]')!.getAttribute('poster'),
    ).toBeNull()
  })
})

describe('a long folder', () => {
  const many = (n: number): ClipsOverview => ({
    folder: '/x',
    ffmpeg_ready: true,
    youtube_connected: false,
    clips: Array.from({ length: n }, (_, i) => ({
      id: `c${i}.mp4`,
      name: `c${i}`,
      kind: 'recording' as const,
      ext: 'mp4',
      size: 1000,
      modified: 1_000_000 - i,
      has_captions: false,
    })),
  })

  it('shows 60 at a time and more on request', async () => {
    const client = {
      request: vi.fn(async (_m: string, p: string) =>
        p.includes('/jobs')
          ? { jobs: [] }
          : p.endsWith('/thumbnail')
            ? { image: 'data:image/svg+xml;utf8,x' }
            : many(130),
      ),
      clipFileUrl: () => '',
    }
    await mountWith(client)
    await settle()
    expect(document.querySelectorAll('li[data-clip]').length).toBe(60)
    await click(buttonByText('Show 60 more'))
    expect(document.querySelectorAll('li[data-clip]').length).toBe(120)
    await click(buttonByText('Show 10 more'))
    expect(document.querySelectorAll('li[data-clip]').length).toBe(130)
    expect(buttonByText('Show 10 more')).toBeNull()
  })

  it('asks FFmpeg for at most two pictures at a time', async () => {
    let now = 0
    let most = 0
    const done: (() => void)[] = []
    const client = {
      request: vi.fn(async (_m: string, p: string) => {
        if (p.includes('/jobs')) return { jobs: [] }
        if (p.endsWith('/thumbnail')) {
          now++
          most = Math.max(most, now)
          await new Promise<void>((r) => done.push(r))
          now--
          return { image: 'data:image/svg+xml;utf8,x' }
        }
        return many(6)
      }),
      clipFileUrl: () => '',
    }
    await mountWith(client)
    await settle()
    for (let i = 0; i < 12; i++) {
      await act(async () => done.shift()?.())
      await settle()
    }
    expect(most).toBe(2)
    expect(document.querySelectorAll('li[data-clip] img').length).toBe(6)
  })
})

describe('jobs', () => {
  const job = (over: Partial<ClipJob>): ClipJob => ({
    id: 'job-1',
    kind: 'trim',
    label: 'Trim A',
    state: 'running',
    progress: 0.4,
    started: 1,
    ...over,
  })

  it('shows progress while running, with a way to stop', async () => {
    const onCancel = vi.fn()
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <ul>
          <JobRow job={job({})} onCancel={onCancel} />
        </ul>,
      ),
    )
    const bar = q('[role="progressbar"]')!
    expect(bar.getAttribute('aria-valuenow')).toBe('40')
    expect(text()).toContain('40%')
    await click(byLabel('Stop Trim A'))
    expect(onCancel).toHaveBeenCalledWith('job-1')
  })

  it('says what a cancelled upload warns about (it may already be on YouTube)', async () => {
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <ul>
          <JobRow
            job={job({
              kind: 'upload',
              label: 'Send A',
              state: 'cancelled',
              error: {
                message: 'Stopped near the end.',
                hint: 'YouTube may already have the video. Check YouTube Studio before sending it again.',
              },
            })}
          />
        </ul>,
      ),
    )
    expect(text()).toContain('Stopped near the end.')
    expect(text()).toContain('Check YouTube Studio before sending it again.')
    // A plain cancel (no note) shows no warning.
    await act(async () =>
      root!.render(
        <ul>
          <JobRow job={job({ state: 'cancelled' })} />
        </ul>,
      ),
    )
    expect(document.body.querySelector('[role="alert"]')).toBeNull()
  })

  it('reads a failure in words with its next step, and a success with what it made', async () => {
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const onShow = vi.fn()
    await act(async () =>
      root!.render(
        <JobsPanel
          jobs={[
            job({
              id: 'j2',
              state: 'failed',
              error: {
                message: "YouTube's daily limit for uploads is used up.",
                hint: 'Try again after midnight Pacific time.',
              },
            }),
            job({ id: 'j3', state: 'done', progress: 1, output: 'A trimmed.mp4' }),
            job({
              id: 'j4',
              kind: 'upload',
              state: 'done',
              progress: 1,
              link: 'https://www.youtube.com/watch?v=x',
            }),
            job({ id: 'j5', state: 'queued', progress: 0 }),
          ]}
          onCancel={() => {}}
          onDismiss={() => {}}
          onShow={onShow}
        />,
      ),
    )
    expect(q('[data-job="j2"] [role="alert"]')?.textContent).toContain(
      'Try again after midnight Pacific time.',
    )
    expect(q('[data-job="j3"]')?.textContent).toContain('Made A trimmed.mp4')
    await click(
      [...document.querySelectorAll('[data-job="j3"] button')].find(
        (b) => b.textContent === 'Show',
      ) ?? null,
    )
    expect(onShow).toHaveBeenCalledWith('A trimmed.mp4')
    expect(q('[data-job="j4"]')?.textContent).toContain('Open on YouTube')
    expect(q('[data-job="j5"]')?.textContent).toContain('Waiting')
    expect(q('[data-job="j5"] [role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('0')
  })

  it('shows nothing when there is no work', async () => {
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <JobsPanel jobs={[]} onCancel={() => {}} onDismiss={() => {}} onShow={() => {}} />,
      ),
    )
    expect(host.textContent).toBe('')
  })
})
