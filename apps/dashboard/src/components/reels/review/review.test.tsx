// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { act } from 'react'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, FerroClient, reelsApi, type Reel, type ReelSummary } from '@ferrocast/api'
import type { DemoEngine, DemoOptions } from '@ferrocast/api/demo'
import {
  button,
  click,
  mountDemo,
  pageText,
  type,
  waitFor,
  type Mounted,
} from '../../../lib/test-harness'
import { resetProStatus } from '../../../lib/pro-status'
import { useRoute } from '../../../lib/router'
import { useLive } from '../../../lib/store'
import { Reels } from '../../../screens/Reels'
import { Studio } from '../../../screens/Studio'
import { validateReelDoc } from '../core/validate'
import { captionLook, withCaptionLook, withLayout } from './looks'
import { addressReelId, fileName, recordingIds, recordingName } from './names'
import { forgetPlace } from './review'

let m: Mounted | null = null

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
})
beforeEach(() => {
  forgetPlace()
  resetProStatus()
  location.hash = '#/reels'
})
afterEach(async () => {
  await m?.unmount()
  m = null
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

async function mount(
  opts: DemoOptions = {},
  prepare?: (client: FerroClient, engine: DemoEngine) => void | Promise<void>,
  ui = <Reels />,
) {
  m = await mountDemo(ui, { clipStepMs: 5, ...opts }, prepare)
  // The demo has no video files: it draws a still picture instead of the player.
  await act(async () => useLive.setState((s) => ({ conn: { ...s.conn!, mode: 'demo' } })))
  return m
}

const q = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector<T>(sel)
const all = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)]
const current = () => q('[data-current]')?.getAttribute('data-current')
const queued = () => all('.rv-qi[data-reel]')
const keepState = () => queued().map((b) => b.getAttribute('data-keep'))
const exact = (label: string) => all('button').find((b) => b.textContent?.trim() === label) ?? null
const key = async (k: string, init: KeyboardEventInit = {}, on: Element = document.body) =>
  act(async () => {
    on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init }))
  })
const reel = async (id: string): Promise<Reel> => reelsApi(m!.client).open(id)
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))))

async function findMoments() {
  await waitFor(() => !!button(document.body, 'Find moments'), 'the Find button')
  await click(button(document.body, 'Find moments'))
  await waitFor(() => queued().length === 5, 'five moments')
  await waitFor(() => !!q('[data-player]'), 'the preview')
}

describe('Reels: finding', () => {
  it('shows a skeleton, then the newest recording with one button', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[1] === '/api/v1/reels') await gate
        return request(...args)
      }) as typeof client.request
    })
    expect(q('[aria-label="Loading reels"]')).not.toBeNull()
    await act(async () => release())
    await waitFor(() => !!button(document.body, 'Find moments'))
    expect(q<HTMLSelectElement>('select[aria-label="Recording"]')!.selectedOptions[0]!.text).toBe(
      'Stream, 22 Nov',
    )
    expect(exact('Export')?.hasAttribute('disabled')).toBe(true)
  })

  it('shows progress that can be cancelled', async () => {
    await mount({ clipStepMs: 100_000 })
    await waitFor(() => !!button(document.body, 'Find moments'))
    await click(button(document.body, 'Find moments'))
    await waitFor(() => !!q('[role="progressbar"][aria-label="Finding moments"]'))
    await click(exact('Cancel'))
    await waitFor(() => !!button(document.body, 'Find moments'), 'the Find button again')
  })

  it('says so when nothing is found, or the job fails', async () => {
    await mount({}, (_, e) => void (e.reels.findResult = 'none'))
    await waitFor(() => !!button(document.body, 'Find moments'))
    await click(button(document.body, 'Find moments'))
    await waitFor(() => pageText().includes('No moments found in this recording'))
    m!.engine.reels.findResult = 'fail'
    await click(exact('Try again'))
    await waitFor(() => pageText().includes("Ferrocast couldn't read that recording."))
    expect(pageText()).toContain('Check the file plays, then try again.')
    m!.engine.reels.findResult = 'ok'
    await click(exact('Try again'))
    await waitFor(() => queued().length === 5)
  })

  it('offers FFmpeg when it is missing', async () => {
    await mount({}, (_, e) => void (e.reels.ffmpegReady = false))
    await waitFor(() => pageText().includes('FFmpeg isn’t installed'))
    expect(button(document.body, 'Get FFmpeg')).not.toBeNull()
  })

  it('says there are no recordings, with the way to make one', async () => {
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) =>
        args[1].startsWith('/api/v1/clips') && !args[1].includes('jobs')
          ? { folder: '/x', ffmpeg_ready: true, youtube_connected: false, clips: [] }
          : request(...args)) as typeof client.request
    })
    await waitFor(() => pageText().includes('No recordings yet'))
    await click(exact('Open Studio'))
    expect(location.hash).toBe('#/studio/golive')
  })

  it('says the engine is offline and can try again', async () => {
    let down = true
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (down && args[1] === '/api/v1/reels') {
          const { offlineError } = await import('@ferrocast/api')
          throw offlineError()
        }
        return request(...args)
      }) as typeof client.request
    })
    await waitFor(() => pageText().includes("Can't reach Ferrocast."))
    down = false
    await click(button(document.body, /try again|retry/i))
    await waitFor(() => !!button(document.body, 'Find moments'))
  })
})

describe('Reels: keep and skip', () => {
  it('moves through the moments, undoes the last choice and ends on All reviewed', async () => {
    await mount()
    await findMoments()
    const first = current()!
    await click(exact('Keep'))
    await waitFor(() => current() !== first)
    expect(keepState()[0]).toBe('true')
    const second = current()!
    await click(exact('Skip'))
    await waitFor(() => current() !== second)
    expect(keepState().slice(0, 2)).toEqual(['true', 'false'])
    await click(q('[aria-label="Undo"]'))
    await waitFor(() => current() === second)
    expect(keepState()[1]).toBe('null')
    await settle()
    expect((await reel(first)).keep).toBe(true)
    expect((await reel(second)).keep).toBeNull()
    for (let i = 0; i < 4; i++) await click(exact('Keep'))
    await waitFor(() => pageText().includes('All reviewed'))
    expect(exact('Export 5')).not.toBeNull()
    expect(exact('Keep')!.hasAttribute('disabled')).toBe(true)
  })

  it('brings the card back when the choice could not be saved', async () => {
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[1].endsWith('/decision')) {
          const { offlineError } = await import('@ferrocast/api')
          throw offlineError()
        }
        return request(...args)
      }) as typeof client.request
    })
    await findMoments()
    const first = current()!
    await click(exact('Keep'))
    await waitFor(() => current() === first && keepState()[0] === 'null')
  })

  it('works from the keyboard, and leaves typing alone', async () => {
    await mount()
    await findMoments()
    const first = current()!
    await key('ArrowRight')
    await waitFor(() => current() !== first)
    await key('ArrowLeft')
    await waitFor(() => keepState()[1] === 'false')
    await key('u')
    await waitFor(() => keepState()[1] === 'null')
    await key('z', { metaKey: true })
    await waitFor(() => keepState()[0] === 'null' && current() === first)
    await waitFor(() => !!q('[data-player]') && !!q('[aria-label="Play"]'))
    await key(' ')
    await waitFor(() => !!q('[aria-label="Pause"]'))
    await key(' ')
    await waitFor(() => !!q('[aria-label="Play"]'))
    const title = q('input[aria-label="Title"]')!
    await key('ArrowRight', {}, title)
    expect(keepState()[0]).toBe('null')
    await key('e')
    expect(location.hash).toBe(`#/reels/${first}`)
  })

  it('saves a title being typed to its own moment when Keep is clicked', async () => {
    await mount()
    await findMoments()
    const first = current()!
    const input = q<HTMLInputElement>('input[aria-label="Title"]')!
    await act(async () => input.focus())
    await type(input, 'Typed then kept')
    await act(async () => {
      exact('Keep')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    })
    await click(exact('Keep'))
    await waitFor(() => current() !== first)
    await settle()
    expect((await reel(first)).title).toBe('Typed then kept')
    expect((await reel(current()!)).title).not.toBe('Typed then kept')
  })

  it('picks a moment from the list', async () => {
    await mount()
    await findMoments()
    await click(queued()[2]!)
    await waitFor(() => current() === queued()[2]!.getAttribute('data-reel'))
  })
})

describe('Reels: the panel', () => {
  it('saves the title, layout and captions, and shows them at once', async () => {
    await mount()
    await findMoments()
    const id = current()!
    await click(button(document.body, 'Big face'))
    await waitFor(() => q('[data-player]')!.getAttribute('data-layout') === 'face')
    expect(button(document.body, 'Big face')!.getAttribute('aria-pressed')).toBe('true')
    await click(button(document.body, /Hype$/))
    await click(button(document.body, 'Corner cam'))
    const input = q<HTMLInputElement>('input[aria-label="Title"]')!
    await act(async () => input.focus())
    await type(input, 'My title')
    await act(async () => input.blur())
    await settle()
    const saved = await reel(id)
    expect(saved.doc.title).toBe('My title')
    expect(saved.doc.main[0]!.layout.kind).toBe('pip')
    expect(captionLook(saved.doc.captions)).toBe('hype')
    expect(validateReelDoc(saved.doc)).toBeNull()
    expect(queued()[0]!.textContent).toContain('My title')
  })

  it('every layout and caption look makes a valid reel', async () => {
    await mount()
    await findMoments()
    const { doc } = await reel(current()!)
    for (const l of ['split', 'face', 'pip', 'full'] as const)
      expect(validateReelDoc(withLayout(doc, l, { w: 1920, h: 1080 }))).toBeNull()
    for (const c of ['punch', 'hype', 'clean', 'plate'] as const) {
      const next = withCaptionLook(doc, c)
      expect(validateReelDoc(next)).toBeNull()
      expect(captionLook(next.captions)).toBe(c)
    }
  })

  it('puts every layout on every found reel, with and without a camera', async () => {
    await mount()
    await findMoments()
    for (const b of queued()) {
      const { doc } = await reel(b.getAttribute('data-reel')!)
      for (const l of ['split', 'face', 'pip', 'full'] as const) {
        const next = withLayout(doc, l, { w: 1920, h: 1080 })
        expect(validateReelDoc(next)).toBeNull()
        expect(next.main[0]!.layout.kind).toBe(l)
      }
      const cam = doc.main[0]!.cam_area
      if (cam) {
        const pane = withLayout(doc, 'face', { w: 1920, h: 1080 }).main[0]!.layout.panes[0]!
        expect(pane.crop.x).toBeGreaterThanOrEqual(cam.x - 0.001)
        expect(pane.crop.w).toBeLessThanOrEqual(cam.w + 0.001)
      }
    }
  })

  it('adds the change to the newest copy after a 409', async () => {
    await mount()
    await findMoments()
    const id = current()!
    const before = (await reel(id)).rev
    m!.engine.reels.touch(id)
    await click(button(document.body, 'Full game'))
    await settle()
    const saved = await reel(id)
    expect(saved.doc.main[0]!.layout.kind).toBe('full')
    expect(saved.rev).toBe(before + 2)
  })

  it('without Pro the Smart button opens the plans and nothing else changes', async () => {
    await mount()
    await findMoments()
    expect(q('[aria-label="Part of Ferrocast Pro"]')).not.toBeNull()
    await click(button(document.body, 'Smart'))
    expect(location.hash).toBe('#/plans')
  })

  it('with Pro the Smart button offers titles', async () => {
    await mount({ pro: { active: true, features: true } })
    await findMoments()
    await waitFor(() => !q('[aria-label="Part of Ferrocast Pro"]'), 'no Pro chip')
    await click(button(document.body, 'Smart'))
    await waitFor(() => !!q('[aria-label="Title ideas"]'))
    const id = current()!
    await click(q('[aria-label="Title ideas"] button'))
    await settle()
    expect((await reel(id)).title).toBe('No way he hit that!')
  })

  it('offers the speech model, then writes captions when a look is picked', async () => {
    await mount({}, (_, e) => void (e.reels.speechReady = false))
    await findMoments()
    await click(button(document.body, 'Get the speech model'))
    await waitFor(() => !!button(document.body, /Clean$/), 'the caption looks')
    const id = current()!
    await click(button(document.body, /Clean$/))
    await waitFor(() => pageText().includes('Writing the captions'))
    await waitFor(() => !pageText().includes('Writing the captions'))
    await settle()
    const saved = await reel(id)
    expect(captionLook(saved.doc.captions)).toBe('clean')
    expect(saved.doc.captions!.words.length).toBeGreaterThan(0)
    expect(validateReelDoc(saved.doc)).toBeNull()
  })

  it('makes the preview copies before showing a reel', async () => {
    await mount({ clipStepMs: 100 }, (_, e) => void (e.reels.proxyMissing = true))
    await waitFor(() => !!button(document.body, 'Find moments'))
    await click(button(document.body, 'Find moments'))
    await waitFor(() => pageText().includes('Getting the preview ready'))
    await waitFor(() => !!q('[data-player]'), 'the preview', 8000)
  })
})

describe('Reels: export', () => {
  const keepTwo = async () => {
    await findMoments()
    await click(exact('Keep'))
    await click(exact('Keep'))
    await waitFor(() => !!exact('Export 2'))
  }

  it('exports every kept reel and says where each one is', async () => {
    await mount()
    await keepTwo()
    await click(exact('Export 2'))
    await waitFor(() => all('[data-state="done"]').length === 2, 'two exports', 5000)
    await waitFor(() => !!button(document.body, 'Show in folder'), 'the ways out')
    const row = q('[data-export]')!
    expect(row.textContent).toContain('0:24')
    expect(row.querySelector('img')).not.toBeNull()
    expect(pageText()).not.toContain('/Users/demo')
    const shown = vi.spyOn(m!.client, 'request')
    await click(button(row, 'Show in folder'))
    await settle()
    expect(shown.mock.calls.some((c) => c[0] === 'POST' && c[1].endsWith('/show'))).toBe(true)
    expect(q('.rv-path')).toBeNull()
    m!.engine.clips.showFails = true
    await click(button(row, 'Show in folder'))
    await waitFor(() => pageText().includes("The folder couldn't be opened."))
    expect(q('.rv-path')!.textContent).toBe('/Users/demo/Movies/Ferrocast/No way he hit that.mp4')
    await click(button(row, 'Upload to YouTube'))
    await waitFor(() => !!button(row, 'Send to YouTube'))
    expect(row.querySelector('[role="switch"]')!.getAttribute('aria-checked')).toBe('true')
    await click(exact('Back to moments'))
    await waitFor(() => queued().length === 5)
  })

  it('exports a reel again only after an edit, and keeps the finished ones at hand', async () => {
    await mount()
    await keepTwo()
    await click(exact('Export 2'))
    await waitFor(() => all('[data-state="done"]').length === 2, 'two exports', 5000)
    await click(exact('Back to moments'))
    await waitFor(() => !!exact('Exported'))
    const sent = vi.spyOn(m!.client, 'request')
    const exportsSent = () => sent.mock.calls.filter((c) => c[1].endsWith('/export')).length
    await click(exact('Exported'))
    await waitFor(() => all('[data-state="done"]').length === 2)
    await waitFor(() => !!button(document.body, 'Upload to YouTube'))
    expect(exportsSent()).toBe(0)

    await click(exact('Back to moments'))
    await click(queued()[0]!)
    const input = q<HTMLInputElement>('input[aria-label="Title"]')!
    await act(async () => input.focus())
    await type(input, 'A new title')
    await act(async () => input.blur())
    await waitFor(() => !!exact('Export 1'))
    await click(exact('Export 1'))
    await waitFor(() => all('[data-state="done"]').length === 2, 'the edited one again', 5000)
    expect(exportsSent()).toBe(1)
  })

  it('keeps the reel and says what to do when YouTube’s daily limit is used up', async () => {
    await mount()
    await findMoments()
    const input = q<HTMLInputElement>('input[aria-label="Title"]')!
    await act(async () => input.focus())
    await type(input, 'quota test')
    await act(async () => input.blur())
    await click(exact('Keep'))
    await click(exact('Export 1'))
    await waitFor(() => !!button(document.body, 'Upload to YouTube'), 'upload', 5000)
    await click(button(document.body, 'Upload to YouTube'))
    await waitFor(() => !!button(document.body, 'Send to YouTube'))
    await click(button(document.body, 'Send to YouTube'))
    await waitFor(() => pageText().includes('daily limit'), 'the limit', 5000)
    expect(pageText()).toContain('It resets after midnight Pacific time')
    // The form closes, the message stays on the row and the folder is the main way out.
    await waitFor(() => !button(document.body, 'Send to YouTube'))
    expect(button(document.body, 'Show in folder')).not.toBeNull()
    expect(button(document.body, 'Upload to YouTube')).not.toBeNull()
  })

  it('switches recording from the first screen, keeping one button', async () => {
    await mount({ clipStepMs: 100_000 })
    await waitFor(() => !!button(document.body, 'Find moments'))
    const name = () => q('.rv-source-card h2')!.textContent
    expect(name()).toBe('Stream, 22 Nov')
    await waitFor(() => q('.rv-length')!.textContent!.includes(':'), 'the length')
    expect(q('.rv-shot img')).not.toBeNull()
    await click(q('[aria-label="Other recordings"] button'))
    expect(name()).toBe('Boss fight')
    await click(button(document.body, 'Find moments'))
    await waitFor(() => !!q('.rv-shot [role="progressbar"]'), 'progress on the picture')
    expect(name()).toBe('Boss fight')
  })

  it('offers layout and captions in the Look sheet', async () => {
    await mount()
    await findMoments()
    await click(exact('Look'))
    const sheet = () => q('dialog .rv-look')!
    await waitFor(() => !!sheet())
    await click(button(sheet(), 'Full game'))
    await click(button(sheet(), /Hype$/))
    await settle()
    const saved = await reel(current()!)
    expect(saved.doc.main[0]!.layout.kind).toBe('full')
    expect(captionLook(saved.doc.captions)).toBe('hype')
    const before = current()
    await key('ArrowRight')
    expect(current()).toBe(before)
  })

  it('shows why an export failed, with Try again', async () => {
    let broken = true
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (broken && args[1].endsWith('/export')) {
          const { offlineError } = await import('@ferrocast/api')
          throw offlineError()
        }
        return request(...args)
      }) as typeof client.request
    })
    await findMoments()
    await click(exact('Keep'))
    await click(exact('Export 1'))
    await waitFor(() => pageText().includes("Can't reach Ferrocast."))
    broken = false
    await click(exact('Try again'))
    await waitFor(() => all('[data-state="done"]').length === 1, 'the export', 5000)
  })
})

describe('Reels: routes', () => {
  it('is not offered on a phone', async () => {
    await mount()
    await act(async () => useLive.setState({ remote: { role: 'owner' } as never }))
    expect(pageText()).toContain('Reels are made on your PC.')
    await act(async () => useLive.setState({ remote: null }))
  })

  it('offers a way back when a reel is gone', async () => {
    await mount({}, undefined, <Reels id="reel-1" />)
    await waitFor(() => pageText().includes("That reel isn't there any more."))
    expect(button(document.querySelector('[data-editor-error]')!, 'Reels')).toBeTruthy()
  })

  it('has a Make reels button on the Clips tab', async () => {
    await mount({}, undefined, <Studio section="clips" />)
    await waitFor(() => !!button(document.body, 'Make reels'))
    await click(button(document.body, 'Make reels'))
    expect(location.hash).toBe('#/reels')
  })

  it('names recordings and export files plainly', () => {
    expect(recordingName('Stream 2026-11-22 20-00.mkv')).toBe('Stream, 22 Nov')
    expect(recordingName('Boss fight.mp4')).toBe('Boss fight')
    expect(fileName('What? A 1/2 chance..')).toBe('What A 12 chance')
    expect(fileName('CON')).toBe('Reel')
  })

  it('looks for moments in recordings, not in the reels made from them', () => {
    const files = [
      { id: 'Stream 1.mkv', modified: 1, kind: 'recording' },
      { id: 'No way.mp4', modified: 5, kind: 'edit' },
      { id: 'Stream 2.mkv', modified: 2, kind: 'recording' },
    ]
    const reels = [
      { source: { clip: 'Stream 1.mkv' }, exported: null },
      { source: { clip: 'gone.mkv' }, exported: null },
      { source: null, exported: null },
    ]
    expect(recordingIds(files, reels)).toEqual(['Stream 2.mkv', 'Stream 1.mkv', 'gone.mkv'])
  })

  it('takes a reel from the address, and nothing from a broken one', () => {
    expect(addressReelId('#/reels/a%20b')).toBe('a b')
    expect(addressReelId('#/reels?reel=r1')).toBe('r1')
    expect(addressReelId('#/reels/%E0%')).toBeNull()
  })

  it('excludes exported reels even when marked as recording and puts the newest first', () => {
    const files = [
      { id: 'Stream 1.mkv', modified: 10, kind: 'recording' },
      { id: 'Stream 2.mkv', modified: 20, kind: 'recording' },
      { id: 'Stream 3.mkv', modified: 30, kind: 'recording' },
      { id: 'Finished A.mp4', modified: 40, kind: 'recording' },
      { id: 'Finished B.mp4', modified: 50, kind: 'edit' },
    ]
    const reels = [
      { source: { clip: 'Stream 1.mkv' }, exported: 'Finished A.mp4' },
      { source: { clip: 'Stream 2.mkv' }, exported: null },
      { source: { clip: 'Finished B.mp4' }, exported: null },
    ]
    expect(recordingIds(files, reels)).toEqual(['Stream 3.mkv', 'Stream 2.mkv', 'Stream 1.mkv'])
  })
})

describe('Reels: bug regressions', () => {
  it('#1: keeps newly added job when an in-flight jobs poll resolves later', async () => {
    let holdFirstPoll: (() => void) | null = null
    let pollCount = 0
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && args[1] === '/api/v1/clips/jobs') {
          pollCount++
          if (pollCount === 1) {
            const snapshot = await request(...args)
            await new Promise<void>((r) => (holdFirstPoll = r))
            return snapshot
          }
        }
        return request(...args)
      }) as typeof client.request
    })
    await waitFor(() => !!button(document.body, 'Find moments') && !!holdFirstPoll)
    await click(button(document.body, 'Find moments'))
    await waitFor(() => !!q('[role="progressbar"][aria-label="Finding moments"]'))
    // Resolve the stale pre-find poll; progress bar must NOT vanish.
    await act(async () => holdFirstPoll?.())
    await settle()
    expect(
      q('[role="progressbar"][aria-label="Finding moments"]') || queued().length === 5,
    ).toBeTruthy()
    await waitFor(() => queued().length === 5, 'five moments after stale poll', 4000)
  })

  it('#2: disables recording select while finding and reloads reels when returning mid-find', async () => {
    let jobDone = false
    let reelsCalls = 0
    await mount({ clipStepMs: 15 }, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && args[1] === '/api/v1/reels') {
          reelsCalls++
          return {
            ffmpeg_ready: true,
            speech_ready: true,
            reels: jobDone
              ? [
                  {
                    id: 'ret_1',
                    title: 'Returned moment',
                    dur: 12_000,
                    keep: null,
                    score: 1,
                    rev: 1,
                    why: [],
                    source: { clip: 'Stream 2026-11-22 20-00.mkv', at: 0, end: 12_000 },
                  },
                ]
              : [],
          }
        }
        if (args[0] === 'GET' && args[1] === '/api/v1/clips/jobs') {
          return {
            jobs: [
              {
                id: 'find_returning',
                kind: 'find',
                state: jobDone ? 'done' : 'running',
                progress: jobDone ? 1 : 0.4,
                label: 'Stream 2026-11-22 20-00.mkv',
                error: null,
              },
            ],
          }
        }
        return request(...args)
      }) as typeof client.request
    })
    await waitFor(() => !!q('[role="progressbar"][aria-label="Finding moments"]'))
    const select = q<HTMLSelectElement>('select[aria-label="Recording"]')!
    expect(select.disabled).toBe(true)
    const callsBefore = reelsCalls
    jobDone = true
    await waitFor(
      () =>
        reelsCalls > callsBefore && queued().length === 1 && pageText().includes('Returned moment'),
      'reels reloaded after returning mid-find',
      4000,
    )
  })

  it('#3: edit and leaving Review flush in-flight doc saves before navigating', async () => {
    let releaseSave: (() => void) | null = null
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'PUT' && args[1].startsWith('/api/v1/reels/')) {
          await new Promise<void>((r) => (releaseSave = r))
        }
        return request(...args)
      }) as typeof client.request
    })
    await findMoments()
    const id = current()!
    const input = q<HTMLInputElement>('input[aria-label="Title"]')!
    await act(async () => input.focus())
    await type(input, 'Flushed title')
    await act(async () => input.blur())
    await waitFor(() => !!releaseSave)
    await click(exact('Edit'))
    expect(location.hash).toBe('#/reels')
    await act(async () => releaseSave?.())
    await waitFor(() => location.hash === `#/reels/${id}`)
  })

  it('#7: export guards Export button on showExports, double Try again, failed save abort, and keys', async () => {
    let saveFails = false
    let exportCalls = 0
    await mount({}, (client, engine) => {
      engine.reels.speechReady = true
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'PUT' && args[1].startsWith('/api/v1/reels/') && saveFails) {
          const { offlineError } = await import('@ferrocast/api')
          throw offlineError()
        }
        if (args[0] === 'POST' && args[1].endsWith('/export')) {
          exportCalls++
          if (exportCalls >= 2) {
            await new Promise((r) => setTimeout(r, 60))
          }
          const { offlineError } = await import('@ferrocast/api')
          if (exportCalls === 1) throw offlineError()
        }
        return request(...args)
      }) as typeof client.request
    })
    await findMoments()
    // Edit reel-1 while save fails, then keep it so export sees the failed save
    saveFails = true
    const input = q<HTMLInputElement>('input[aria-label="Title"]')!
    await act(async () => input.focus())
    await type(input, 'Unsaved')
    await act(async () => input.blur())
    await click(exact('Keep'))
    await waitFor(() => !!exact('Export 1'))
    await click(exact('Export 1'))
    await settle()
    expect(exportCalls).toBe(0)
    saveFails = false

    // Re-save reel-1 cleanly, then export starts and fails once on offlineError -> retry
    await click(queued()[0]!)
    await waitFor(() => current() === 'reel-1')
    const input1 = q<HTMLInputElement>('input[aria-label="Title"]')!
    await act(async () => input1.focus())
    await type(input1, 'Saved now')
    await act(async () => input1.blur())
    await click(exact('Export 1'))
    await waitFor(() => !!q('[data-state="failed"]'))
    const headerExport = document.querySelector<HTMLButtonElement>('header .rv-primary')!
    expect(headerExport.disabled).toBe(true)

    const retryBtn = exact('Try again') as HTMLButtonElement
    await act(async () => {
      retryBtn.click()
      retryBtn.click()
    })
    await waitFor(() => exportCalls === 2)
    await settle()
    expect(exportCalls).toBe(2)
  })

  it('#8: dedupes in-flight makeWords, isolates writing state per reel, disables Export while writing, and recovers if job vanishes', async () => {
    let releaseWordsPost: ((j: unknown) => void) | null = null
    let postWordsCalls = 0
    await mount({ clipStepMs: 80 }, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && /^\/api\/v1\/reels\/reel-[^/]+$/.test(args[1])) {
          const r = (await request(...args)) as Reel
          if (r.doc.captions) r.doc.captions.words = []
          return r
        }
        if (args[0] === 'POST' && args[1].endsWith('/words')) {
          postWordsCalls++
          return await new Promise<unknown>((r) => (releaseWordsPost = r))
        }
        return request(...args)
      }) as typeof client.request
    })
    await findMoments()
    await click(exact('Keep'))
    await waitFor(() => !!exact('Export 1'))
    const reelA = current()!
    const cleanBtn = document.querySelector<HTMLButtonElement>('[data-look="clean"]')!
    const hypeBtn = document.querySelector<HTMLButtonElement>('[data-look="hype"]')!
    await act(async () => {
      cleanBtn.click()
      hypeBtn.click()
    })
    expect(postWordsCalls).toBe(1)
    expect(pageText()).toContain('Writing the captions')
    expect(document.querySelector<HTMLButtonElement>('header .rv-primary')!.disabled).toBe(true)

    // Reel B's captions must NOT be locked by Reel A's writing state
    const reelBBtn = queued().find((b) => b.getAttribute('data-reel') !== reelA)!
    const reelB = reelBBtn.getAttribute('data-reel')!
    await click(reelBBtn)
    await waitFor(() => current() === reelB)
    expect(pageText()).not.toContain('Writing the captions')
    expect(document.querySelector<HTMLButtonElement>('[data-look="clean"]')!.disabled).toBe(false)

    // Back to Reel A; resolve makeWords with a job that later disappears from poll
    await click(queued().find((b) => b.getAttribute('data-reel') === reelA)!)
    await waitFor(() => current() === reelA)
    await act(async () =>
      releaseWordsPost?.({
        id: 'vanished_words_job',
        kind: 'words',
        state: 'running',
        progress: 0.2,
        label: 'Words',
        error: null,
      }),
    )
    await waitFor(
      () => !pageText().includes('Writing the captions'),
      'clears vanished job lock',
      3000,
    )
  })

  it('#9: blurs Recording select on change and via noFocus so keyboard shortcuts work', async () => {
    await mount()
    await findMoments()
    const sel = q<HTMLSelectElement>('select[aria-label="Recording"]')!
    await act(async () => sel.focus())
    expect(document.activeElement).toBe(sel)
    const first = current()!
    await act(async () => {
      exact('Keep')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    })
    await click(exact('Keep'))
    await waitFor(() => current() !== first)
    expect(document.activeElement).not.toBe(sel)
    await key('ArrowRight')
    await waitFor(() => keepState()[1] === 'true')

    // Changing Recording also blurs the select
    await act(async () => {
      sel.focus()
      sel.value = sel.options[1]!.value
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(document.activeElement).not.toBe(sel)
  })

  it('#11: keeps Reel 2 upload form open when Reel 1 upload fails, and shows fallback error when failed job.error is null', async () => {
    await mount({ clipStepMs: 10 })
    await findMoments()
    await click(exact('Keep'))
    await click(exact('Keep'))
    await waitFor(() => !!exact('Export 2'))
    await click(exact('Export 2'))
    await waitFor(() => all('[data-state="done"]').length === 2, 'two done exports', 5000)
    await waitFor(() => all('.rv-out').length === 2 && !!button(document.body, 'Upload to YouTube'))

    const rows = all('.rv-out')
    await click(button(rows[0]!, 'Upload to YouTube'))
    // Demo fails upload when title includes 'quota test'
    const row1Title = rows[0]!.querySelector<HTMLInputElement>('input')!
    await type(row1Title, 'quota test')
    await click(button(rows[0]!, 'Send to YouTube'))
    // Immediately open Row 2 upload form before Row 1 fails
    await click(button(rows[1]!, 'Upload to YouTube'))
    await waitFor(() => !!button(rows[1]!, 'Send to YouTube'))
    await waitFor(() => pageText().includes('daily limit'), 'row 1 upload fails', 4000)
    expect(button(rows[1]!, 'Send to YouTube')).not.toBeNull()
  })

  it('#11b: renders fallback alert and Try again when a failed export job has error: null', async () => {
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        const res = await request(...args)
        if (args[0] === 'GET' && args[1] === '/api/v1/clips/jobs') {
          const body = res as {
            jobs: { kind: string; state: string; progress: number; error: unknown }[]
          }
          for (const j of body.jobs) {
            if (j.kind === 'export') {
              j.state = 'failed'
              j.progress = 0
              j.error = null
            }
          }
        }
        return res
      }) as typeof client.request
    })
    await findMoments()
    await click(exact('Keep'))
    await click(exact('Export 1'))
    await waitFor(() => !!q('[data-state="failed"] [role="alert"]'), 'fallback failed alert', 3000)
    expect(button(q('[data-state="failed"]')!, 'Try again')).not.toBeNull()
  })

  it('#12: ignores stale Smart result after switching reel and ignores IME composing Enter', async () => {
    let releaseSmart: ((v: unknown) => void) | null = null
    await mount({ pro: { active: true, features: true } }, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'POST' && args[1].endsWith('/smart')) {
          return await new Promise<unknown>((r) => (releaseSmart = r))
        }
        return request(...args)
      }) as typeof client.request
    })
    await findMoments()
    await click(button(document.body, 'Smart'))
    await waitFor(() => !!releaseSmart)
    const second = queued()[1]!.getAttribute('data-reel')!
    await click(queued()[1]!)
    await waitFor(() => current() === second)
    await act(async () => releaseSmart?.({ titles: ['Stale Idea From A'] }))
    await settle()
    expect(pageText()).not.toContain('Stale Idea From A')

    // IME composing Enter should not blur title input
    const input = q<HTMLInputElement>('input[aria-label="Title"]')!
    await act(async () => input.focus())
    expect(document.activeElement).toBe(input)
    await act(async () => {
      const ev = new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: true,
        keyCode: 229,
        bubbles: true,
      })
      input.dispatchEvent(ev)
    })
    expect(document.activeElement).toBe(input)
  })

  it('#13: exiting card unmounts Preview player immediately and shows still thumbnail while leaving', async () => {
    await mount()
    await findMoments()
    const first = current()!
    MotionGlobalConfig.skipAnimations = false
    try {
      await click(exact('Keep'))
      await waitFor(() => all('.rv-reel').length >= 1 && current() !== first)
      const exiting = all('.rv-reel').find((el) => el.getAttribute('data-current') === first)
      if (exiting) {
        expect(exiting.querySelector('[data-player]')).toBeNull()
        expect(exiting.querySelector('.rv-still')).not.toBeNull()
      }
    } finally {
      MotionGlobalConfig.skipAnimations = true
    }
  })

  it('#16: probes separate cam file for its real size and waits for pending probe before applying layout', async () => {
    let releaseCamProbe: ((v: unknown) => void) | null = null
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && /^\/api\/v1\/reels\/reel-[^/]+$/.test(args[1])) {
          const r = (await request(...args)) as Reel
          r.doc.media.cam = { kind: 'clip', ref: 'cam_only.mkv' }
          r.doc.main[0]!.cam = { media: 'cam', offset: 0 }
          delete r.doc.main[0]!.cam_area
          return r
        }
        if (args[0] === 'GET' && args[1].endsWith('/proxy')) {
          const view = (await request(...args)) as {
            media: Record<string, { from: number; to: number; w?: number; h?: number }>
          }
          if (view.media.rec && !view.media.cam) {
            view.media.cam = { from: 0, to: 300_000, w: 640, h: 480 }
          }
          return view
        }
        if (args[0] === 'GET' && args[1] === '/api/v1/clips/cam_only.mkv') {
          return await new Promise<unknown>((r) => (releaseCamProbe = r))
        }
        return request(...args)
      }) as typeof client.request
    })
    await findMoments()
    await waitFor(() => !!releaseCamProbe)
    const id = current()!
    await click(button(document.body, 'Big face'))
    await settle()
    // Should still not have saved fallback 16:9 crop before cam probe settled.
    await act(async () =>
      releaseCamProbe?.({
        width: 640,
        height: 480,
        duration_ms: 20_000,
        fps: 30,
        has_audio: true,
      }),
    )
    await settle()
    const saved = await reel(id)
    expect(saved.doc.main[0]!.layout.kind).toBe('face')
    // 4:3 (640x480 = 1.333) filling 9:16 (0.5625) -> crop.w ~= 0.5625 / 1.333 = 0.42188 (vs 16:9's 0.31641)
    expect(saved.doc.main[0]!.layout.panes[0]!.crop.w).toBeCloseTo(0.42188, 3)

    // Also verify direct withLayout supports Record<string, SourceSize>
    const mapped = withLayout(saved.doc, 'face', {
      rec: { w: 1920, h: 1080 },
      cam: { w: 640, h: 480 },
    })
    expect(mapped.main[0]!.layout.panes[0]!.crop.w).toBeCloseTo(0.42188, 3)
  })

  it('#17: blocks Space during making proxy, checks role=dialog/contenteditable, mutates status on repeat Undo, preserves memory', async () => {
    await mount({ clipStepMs: 40 }, (_, e) => void (e.reels.proxyMissing = true))
    await waitFor(() => !!button(document.body, 'Find moments'))
    await click(button(document.body, 'Find moments'))
    await waitFor(() => pageText().includes('Getting the preview ready'))
    // Space while preview is making must NOT crash or start playback
    await key(' ')
    expect(q('[aria-label="Pause"]')).toBeNull()

    await waitFor(() => !!q('[data-player]'), 'ready preview', 5000)

    // role="dialog" and [contenteditable] without ="true" must block keyboard shortcuts
    const dlg = document.createElement('div')
    dlg.setAttribute('role', 'dialog')
    document.body.appendChild(dlg)
    const idBefore = current()
    await key('ArrowRight')
    expect(current()).toBe(idBefore)
    dlg.remove()

    const ce = document.createElement('div')
    ce.setAttribute('contenteditable', '')
    document.body.appendChild(ce)
    await key('ArrowRight', {}, ce)
    expect(current()).toBe(idBefore)
    ce.remove()

    // Two Undos in a row replace status DOM node so screen readers re-announce
    await click(exact('Keep'))
    await click(exact('Keep'))
    await click(q('[aria-label="Undo"]'))
    const status = q('p[role="status"].sr-only')!
    const firstNode = status.firstChild
    expect(status.textContent).toContain('Undone')
    await click(q('[aria-label="Undo"]'))
    expect(status.firstChild).not.toBe(firstNode)
  })

  it('#18: NeedsFfmpeg stops polling cleanly on error and unmount; useProxies stops before makeProxy on unmount', async () => {
    let ffmpegCalls = 0
    const failFfmpeg = true
    await mount({}, (client, e) => {
      e.reels.ffmpegReady = false
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[1].includes('/golive/ffmpeg')) {
          ffmpegCalls++
          if (failFfmpeg && ffmpegCalls === 1) return { state: 'downloading', percent: 40 }
          const { offlineError } = await import('@ferrocast/api')
          throw offlineError()
        }
        return request(...args)
      }) as typeof client.request
    })
    await waitFor(() => !!button(document.body, 'Get FFmpeg'))
    await click(button(document.body, 'Get FFmpeg'))
    await waitFor(() => ffmpegCalls >= 2, 'one poll attempt')
    const afterFail = ffmpegCalls
    await new Promise((r) => setTimeout(r, 1700))
    // Must stop polling after failure instead of spamming every 1.5s
    expect(ffmpegCalls).toBe(afterFail)
    const cur = m
    m = null
    await cur?.unmount()

    // Speech model check on mount restores downloading state & useProxies avoids makeProxy after unmount
    let proxyChecks = 0
    let makeProxyCalls = 0
    let releaseProxy!: () => void
    const proxyGate = new Promise<void>((r) => (releaseProxy = r))
    const mount2 = await mount({}, (client, e) => {
      e.reels.speechReady = false
      e.reels.proxyMissing = true
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && args[1].endsWith('/speech/models')) {
          return [{ id: 'base', state: 'downloading', percent: 55, reason: null }]
        }
        if (args[0] === 'GET' && args[1].endsWith('/proxy')) {
          proxyChecks++
          await proxyGate
        }
        if (args[0] === 'POST' && args[1].endsWith('/proxy')) makeProxyCalls++
        return request(...args)
      }) as typeof client.request
    })
    await waitFor(() => !!button(document.body, 'Find moments'))
    await click(button(document.body, 'Find moments'))
    await waitFor(
      () => proxyChecks >= 1 && pageText().includes('Getting the speech model, 55%'),
      'speech state + proxy check',
      4000,
    )
    m = null
    await mount2.unmount()
    await act(async () => releaseProxy())
    await settle()
    expect(makeProxyCalls).toBe(0)
  })

  it('#17b: preserves memory across initial loading renders', async () => {
    await mount()
    await findMoments()
    const firstClipList = await m!.client.request<{ reels: ReelSummary[] }>('GET', '/api/v1/reels')
    const second = queued()[1]!.getAttribute('data-reel')!
    await click(queued()[1]!)
    await waitFor(() => current() === second)
    const firstMount = m
    m = null
    await firstMount?.unmount()

    let releaseLoad!: () => void
    const loadGate = new Promise<void>((r) => (releaseLoad = r))
    const secondMount = await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[1] === '/api/v1/reels') await loadGate
        return request(...args)
      }) as typeof client.request
    })
    // Immediate unmount while loading must NOT overwrite memory with null
    m = null
    await secondMount.unmount()

    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && args[1] === '/api/v1/reels') {
          return { ffmpeg_ready: true, speech_ready: true, reels: firstClipList.reels }
        }
        return request(...args)
      }) as typeof client.request
    })
    await waitFor(() => queued().length === 5)
    expect(current()).toBe(second)
    releaseLoad()
  })

  it('#17c: togglePlay seeks back to 0 when summary.dur exceeds layoutMain total', async () => {
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && /^\/api\/v1\/reels\/reel-[^/]+$/.test(args[1])) {
          const r = (await request(...args)) as Reel
          r.dur = 5000
          r.doc.main = [{ ...r.doc.main[0]!, in: 0, out: 150, speed: 1, zooms: [] }]
          return r
        }
        return request(...args)
      }) as typeof client.request
    })
    await findMoments()
    // Play the 150ms reel until Still pauses at the end (150ms < summary.dur 5000ms)
    await key(' ')
    await waitFor(() => !!q('[aria-label="Pause"]'))
    await waitFor(() => !!q('[aria-label="Play"]'), 'auto-pause at 150ms', 2000)
    // Pressing Play again must seek to 0 and resume playing rather than staying stuck at 150ms
    await key(' ')
    await waitFor(() => !!q('[aria-label="Pause"]'), 'resumed playback from 0', 1000)
  })

  it('#27: disables recording picker while startFind request is in flight', async () => {
    let releaseFind!: () => void
    const findGate = new Promise<void>((r) => (releaseFind = r))
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'POST' && args[1] === '/api/v1/reels/find') await findGate
        return request(...args)
      }) as typeof client.request
    })

    await waitFor(() => !!button(document.body, 'Find moments'))
    await click(button(document.body, 'Find moments'))
    await waitFor(
      () => button(document.body, 'Find moments')?.getAttribute('aria-busy') === 'true',
      'starting state active',
    )

    expect(q<HTMLSelectElement>('select[aria-label="Recording"]')!.disabled).toBe(true)
    const otherBtns = all('[aria-label="Other recordings"] button')
    expect(otherBtns.length).toBeGreaterThan(0)
    for (const btn of otherBtns) {
      expect((btn as HTMLButtonElement).disabled).toBe(true)
    }

    releaseFind()
    await waitFor(() => queued().length === 5, 'find completes after release')
  })

  it('#28: clears dirty title draft when switching between two reels with identical saved titles', async () => {
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        const res = await request(...args)
        if (args[0] === 'GET' && args[1] === '/api/v1/reels') {
          const body = res as { ffmpeg_ready: boolean; speech_ready: boolean; reels: ReelSummary[] }
          body.reels = body.reels.map((r) => ({ ...r, title: 'Same title' }))
        }
        if (args[0] === 'GET' && /^\/api\/v1\/reels\/reel-[^/]+$/.test(args[1])) {
          const r = res as Reel
          r.title = 'Same title'
          r.doc.title = 'Same title'
        }
        return res
      }) as typeof client.request
    })
    await findMoments()

    const titleInput = q<HTMLInputElement>('input[aria-label="Title"]')!
    expect(titleInput.value).toBe('Same title')
    await act(async () => titleInput.focus())
    await type(titleInput, 'Dirty draft on A')

    // Switch directly to reel 2 without blurring
    await click(queued()[1]!)
    await waitFor(() => current() !== 'reel-1')
    expect(q<HTMLInputElement>('input[aria-label="Title"]')!.value).toBe('Same title')
  })

  it('#29: keeps Export disabled and writing state active until reels.words resolves and attaches words', async () => {
    let releaseWordsGet!: () => void
    const wordsGetGate = new Promise<void>((r) => (releaseWordsGet = r))
    let wordsGetCalled = false
    let exportedDocWords = -1
    const clearedOnOpen = new Set<string>()

    await mount({ clipStepMs: 15 }, (client, engine) => {
      engine.reels.speechReady = true
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && /^\/api\/v1\/reels\/reel-[^/]+$/.test(args[1])) {
          const r = (await request(...args)) as Reel
          if (r.doc.captions && !clearedOnOpen.has(args[1])) {
            clearedOnOpen.add(args[1])
            r.doc.captions.words = []
          }
          return r
        }
        if (args[0] === 'GET' && args[1].endsWith('/words')) {
          wordsGetCalled = true
          await wordsGetGate
          return { words: [{ at: 200, end: 800, text: 'Attached' }] }
        }
        if (args[0] === 'POST' && args[1].endsWith('/export')) {
          const opened = (await request('GET', '/api/v1/reels/reel-1')) as Reel
          exportedDocWords = opened.doc.captions?.words.length ?? 0
        }
        return request(...args)
      }) as typeof client.request
    })

    await findMoments()
    await click(exact('Keep'))
    await waitFor(() => !!exact('Export 1'))
    await click(queued()[0]!)
    await waitFor(() => current() === 'reel-1')
    await click(document.querySelector<HTMLButtonElement>('[data-look="clean"]')!)

    await waitFor(() => wordsGetCalled, 'words job finished and GET /words is pending')
    expect(document.querySelector<HTMLButtonElement>('header .rv-primary')!.disabled).toBe(true)

    releaseWordsGet()
    await waitFor(
      () => !document.querySelector<HTMLButtonElement>('header .rv-primary')!.disabled,
      'Export re-enabled once words finish saving',
    )
    await click(exact('Export 1'))
    await waitFor(() => exportedDocWords >= 0, 'export called')
    expect(exportedDocWords).toBe(1)
  })

  it('#30: attaches finished words job to reel A even when Review unmounted to edit reel B', async () => {
    let wordsJobDone = false
    let savedWordsCount = 0
    const clearedOnOpen = new Set<string>()
    function RouteHost() {
      const r = useRoute()
      return (
        <Reels
          id={r.name === 'reels' ? r.id : undefined}
          {...(r.name === 'reels' && r.resources ? { resources: true } : {})}
        />
      )
    }

    await mount(
      { clipStepMs: 15 },
      (client, engine) => {
        engine.reels.speechReady = true
        const request = client.request.bind(client)
        client.request = (async (...args: Parameters<typeof request>) => {
          if (args[0] === 'GET' && /^\/api\/v1\/reels\/reel-[^/]+$/.test(args[1])) {
            const r = (await request(...args)) as Reel
            if (r.doc.captions && !clearedOnOpen.has(args[1])) {
              clearedOnOpen.add(args[1])
              r.doc.captions.words = []
            }
            return r
          }
          if (args[0] === 'PUT' && args[1] === '/api/v1/reels/reel-1') {
            const payload = args[2] as { doc: Reel['doc'] }
            savedWordsCount = payload.doc.captions?.words.length ?? 0
          }
          if (args[0] === 'POST' && args[1] === '/api/v1/reels/reel-1/words') {
            return {
              id: 'job_w_cross',
              kind: 'words',
              state: 'running',
              progress: 0.4,
              label: 'Words',
              error: null,
            }
          }
          if (args[0] === 'GET' && args[1] === '/api/v1/clips/jobs') {
            const res = (await request(...args)) as { jobs: unknown[] }
            res.jobs.push({
              id: 'job_w_cross',
              kind: 'words',
              state: wordsJobDone ? 'done' : 'running',
              progress: wordsJobDone ? 1 : 0.4,
              label: 'Words',
              error: null,
            })
            return res
          }
          if (args[0] === 'GET' && args[1] === '/api/v1/reels/reel-1/words') {
            return { words: [{ at: 100, end: 600, text: 'Recovered' }] }
          }
          return request(...args)
        }) as typeof client.request
      },
      <RouteHost />,
    )

    await findMoments()
    const firstId = current()!
    expect(firstId).toBe('reel-1')

    await click(document.querySelector<HTMLButtonElement>('[data-look="clean"]')!)
    await waitFor(() => pageText().includes('Writing the captions'))

    // Switch to reel-2 and enter Editor (unmounting Review before reel-1's words job finishes)
    await click(queued()[1]!)
    await waitFor(() => current() === 'reel-2')
    await click(q('.rv-edit')!)
    await waitFor(() => !!q('[data-editor-shell]'), 'opened Editor for reel-2')

    // Now reel-1's words job completes while user is editing reel-2
    wordsJobDone = true
    await waitFor(() => savedWordsCount === 1, 'reel-1 words saved even while Review was unmounted')
  })

  it('#32: re-checks proxy coverage when docs[id] updates to a wider range after 409 conflict reload', async () => {
    let makeProxyCalls = 0
    const serverConflictRev = 5

    await mount({ clipStepMs: 15 }, (client) => {
      let conflictOnce = true
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && args[1] === '/api/v1/reels/reel-1') {
          const r = (await request(...args)) as Reel
          if (!conflictOnce) {
            r.rev = serverConflictRev
            r.doc.main = [{ ...r.doc.main[0]!, in: 0, out: 500_000 }]
          }
          return r
        }
        if (args[0] === 'PUT' && args[1] === '/api/v1/reels/reel-1') {
          if (conflictOnce) {
            conflictOnce = false
            throw new ApiError(409, 'reel_changed', 'Changed elsewhere.')
          }
        }
        if (args[0] === 'POST' && args[1] === '/api/v1/reels/reel-1/proxy') {
          makeProxyCalls++
        }
        return request(...args)
      }) as typeof client.request
    })

    await findMoments()
    const callsBefore = makeProxyCalls
    const input = q<HTMLInputElement>('input[aria-label="Title"]')!
    await act(async () => input.focus())
    await type(input, 'Trigger 409')
    await act(async () => input.blur())

    await waitFor(
      () => makeProxyCalls > callsBefore,
      're-checks proxy coverage when reloaded doc extends past proxy',
    )
  })

  it('#37: allows reopening upload form on a row whose previous upload attempt failed', async () => {
    await mount({ clipStepMs: 10 })
    await findMoments()
    await click(exact('Keep'))
    await waitFor(() => !!exact('Export 1'))
    await click(exact('Export 1'))
    await waitFor(() => !!q('[data-state="done"]'), 'export done', 4000)
    await waitFor(() => !!button(document.body, 'Upload to YouTube'))

    const row = q('.rv-out')!
    await click(button(row, 'Upload to YouTube'))
    await type(row.querySelector<HTMLInputElement>('input')!, 'quota test')
    await click(button(row, 'Send to YouTube'))

    await waitFor(() => pageText().includes('daily limit'), 'upload fails and closes form', 4000)
    await waitFor(() => !button(row, 'Send to YouTube'), 'form closed on failure')

    // Clicking Upload to YouTube again must reopen and stay open
    await click(button(row, 'Upload to YouTube'))
    await settle()
    expect(button(row, 'Send to YouTube')).not.toBeNull()
  })

  it('#38: waits for pending layout probe before flushing and exporting', async () => {
    let releaseCamProbe!: (v: unknown) => void
    let exportedLayout: string | null = null

    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && /^\/api\/v1\/reels\/reel-[^/]+$/.test(args[1])) {
          const r = (await request(...args)) as Reel
          r.doc.media.cam = { kind: 'clip', ref: 'cam_delayed.mkv' }
          r.doc.main[0]!.cam = { media: 'cam', offset: 0 }
          delete r.doc.main[0]!.cam_area
          return r
        }
        if (args[0] === 'GET' && args[1] === '/api/v1/clips/cam_delayed.mkv') {
          return await new Promise<unknown>((r) => (releaseCamProbe = r))
        }
        if (args[0] === 'POST' && args[1] === '/api/v1/reels/reel-1/export') {
          const saved = (await request('GET', '/api/v1/reels/reel-1')) as Reel
          exportedLayout = saved.doc.main[0]!.layout.kind
        }
        return request(...args)
      }) as typeof client.request
    })

    await findMoments()
    await click(exact('Keep'))
    await waitFor(() => !!exact('Export 1'))
    await click(queued()[0]!)
    await waitFor(() => current() === 'reel-1' && !!releaseCamProbe)

    // Pick Big face (awaits cam_delayed probe), then immediately click Export 1
    await click(button(document.body, 'Big face'))
    await click(exact('Export 1'))
    await settle()
    expect(exportedLayout).toBeNull()

    await act(async () =>
      releaseCamProbe({
        width: 640,
        height: 480,
        duration_ms: 20_000,
        fps: 30,
        has_audio: true,
      }),
    )
    await waitFor(() => exportedLayout !== null, 'export runs after layout saves')
    expect(exportedLayout).toBe('face')
  })

  it('#39: does not export a failed Keep and shows the Keep failure clearly in UI', async () => {
    let exportCalls = 0
    const failDecision = true
    let releaseDecision!: () => void
    const decisionGate = new Promise<void>((r) => (releaseDecision = r))

    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'POST' && args[1] === '/api/v1/reels/reel-1/decision') {
          await decisionGate
          if (failDecision) {
            const { offlineError } = await import('@ferrocast/api')
            throw offlineError()
          }
        }
        if (args[0] === 'POST' && args[1].endsWith('/export')) {
          exportCalls++
        }
        return request(...args)
      }) as typeof client.request
    })

    await findMoments()
    await click(exact('Keep'))
    // While reel-1 decision is in-flight (optimistically kept), user clicks Export 1
    await waitFor(() => !!exact('Export 1'))
    await click(exact('Export 1'))

    releaseDecision()
    await waitFor(
      () => pageText().includes('Could not keep') || !!q('.rv-hero [role="alert"]'),
      'Keep failure shown to user',
    )
    await settle()
    expect(exportCalls).toBe(0)
    expect(q('[aria-label="Exported reels"]')).toBeNull()
    expect(q('.rv-qi[data-reel="reel-1"]')?.getAttribute('data-keep')).not.toBe('true')
  })

  it('#40: opens the newest recording, never an exported reel, and honours reel id in address', async () => {
    const baseClips = [
      {
        id: 'Stream 2026-11-20 20-00.mkv',
        name: 'Stream 2026-11-20 20-00',
        kind: 'recording',
        ext: 'mkv',
        size: 1000,
        modified: 1000,
        has_captions: false,
      },
      {
        id: 'Stream 2026-11-24 20-00.mkv',
        name: 'Stream 2026-11-24 20-00',
        kind: 'recording',
        ext: 'mkv',
        size: 1000,
        modified: 2000,
        has_captions: false,
      },
      {
        id: 'Stream 2026-11-27 20-00.mkv',
        name: 'Stream 2026-11-27 20-00',
        kind: 'recording',
        ext: 'mkv',
        size: 1000,
        modified: 3000,
        has_captions: false,
      },
      {
        id: 'Finished Reel.mp4',
        name: 'Finished Reel',
        kind: 'recording',
        ext: 'mp4',
        size: 500,
        modified: 4000,
        has_captions: false,
      },
      {
        id: 'Edited Export.mp4',
        name: 'Edited Export',
        kind: 'edit',
        ext: 'mp4',
        size: 500,
        modified: 5000,
        has_captions: false,
      },
    ]
    const baseReels: ReelSummary[] = [
      {
        id: 'reel-old',
        rev: 1,
        title: 'Old stream moment',
        dur: 15_000,
        keep: null,
        why: [{ kind: 'loud', label: 'You got loud' }],
        score: 80,
        source: { clip: 'Stream 2026-11-20 20-00.mkv', at: 10_000 },
        exported: null,
        updated: 1500,
      },
      {
        id: 'reel-mid',
        rev: 1,
        title: 'Mid stream moment',
        dur: 20_000,
        keep: null,
        why: [{ kind: 'chat_spike', label: 'Chat spiked' }],
        score: 90,
        source: { clip: 'Stream 2026-11-24 20-00.mkv', at: 20_000 },
        exported: 'Finished Reel.mp4',
        updated: 2500,
      },
    ]
    const docFor = (summary: ReelSummary): Reel => ({
      ...summary,
      doc: {
        v: 1,
        title: summary.title,
        hashtags: [],
        canvas: { w: 1080, h: 1920, fps: 60 },
        style: null,
        media: { rec: { kind: 'clip', ref: summary.source!.clip } },
        main: [
          {
            id: 's1',
            media: 'rec',
            cam: null,
            in: 0,
            out: summary.dur,
            speed: 1,
            volume: 100,
            layout: {
              kind: 'full',
              back: { kind: 'blur' },
              panes: [
                {
                  from: 'main',
                  crop: { x: 0, y: 0, w: 1, h: 1 },
                  dst: { x: 0, y: 656, w: 1080, h: 608 },
                  radius: 24,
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
      },
    })
    const installHandlers = (client: FerroClient) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        const [method, path] = args
        if (method === 'GET' && path === '/api/v1/clips') {
          return {
            folder: '/Users/demo/Movies/Ferrocast',
            ffmpeg_ready: true,
            youtube_connected: false,
            clips: baseClips,
          }
        }
        if (method === 'GET' && path === '/api/v1/reels') {
          return {
            ffmpeg_ready: true,
            speech_ready: true,
            essentials_ready: true,
            reels: baseReels,
          }
        }
        if (method === 'GET' && /^\/api\/v1\/reels\/(reel-old|reel-mid)$/.test(path)) {
          const id = path.split('/').pop()!
          return docFor(baseReels.find((r) => r.id === id)!)
        }
        if (method === 'GET' && /^\/api\/v1\/reels\/[^/]+\/proxy$/.test(path)) {
          return { media: { rec: { from: 0, to: 60_000, w: 1920, h: 1080 } } }
        }
        if (method === 'GET' && /^\/api\/v1\/reels\/[^/]+\/thumbnail$/.test(path)) {
          return { image: 'data:image/svg+xml;utf8,thumb' }
        }
        if (method === 'GET' && /^\/api\/v1\/clips\/[^/]+$/.test(path)) {
          return {
            duration_ms: 120_000,
            width: 1920,
            height: 1080,
            has_audio: true,
            has_video: true,
          }
        }
        return request(...args)
      }) as typeof client.request
    }

    await mount({}, installHandlers)
    // The stream just finished has no moments yet: it still opens first, ready to look through.
    await waitFor(() => !!button(document.body, 'Find moments'))
    const otherNames = all('[aria-label="Other recordings"] button').map((b) => b.textContent)
    expect(otherNames).toHaveLength(2)
    expect(otherNames).not.toContain('Finished Reel')
    expect(otherNames).not.toContain('Edited Export')

    // An older one with moments opens straight on them, with Edit in view.
    await click(q<HTMLButtonElement>('[aria-label="Other recordings"] button')!)
    await waitFor(() => !!q('.rv-edit'))
    const select = q<HTMLSelectElement>('select[aria-label="Recording"]')!
    expect(select.value).toBe('Stream 2026-11-24 20-00.mkv')
    expect(current()).toBe('reel-mid')
    expect([...select.options].map((o) => o.value)).toEqual([
      'Stream 2026-11-27 20-00.mkv',
      'Stream 2026-11-24 20-00.mkv',
      'Stream 2026-11-20 20-00.mkv',
    ])

    await m!.unmount()
    m = null
    forgetPlace()

    // Address with a reel id opens that reel's recording even when another recording won default
    location.hash = '#/reels?reel=reel-old'
    await mount({}, installHandlers)
    await waitFor(() => current() === 'reel-old', 'reel-old selected from address')
    expect(q<HTMLSelectElement>('select[aria-label="Recording"]')!.value).toBe(
      'Stream 2026-11-20 20-00.mkv',
    )

    await m!.unmount()
    m = null
    forgetPlace()

    // Route #/reels/<id> still opens that reel in the editor
    location.hash = '#/reels/reel-old'
    function RouteHost() {
      const r = useRoute()
      return (
        <Reels
          id={r.name === 'reels' ? r.id : undefined}
          {...(r.name === 'reels' && r.resources ? { resources: true } : {})}
        />
      )
    }
    await mount({}, installHandlers, <RouteHost />)
    await waitFor(() => !!q('[data-editor-shell]'), 'editor opened for reel-old')
    expect(q<HTMLInputElement>('input[aria-label="Reel title"]')?.value).toBe('Old stream moment')
  })

  it('#41: pins the Edit button in a non-scrolling footer below the scrolling right panel', async () => {
    await mount()
    await findMoments()

    const aside = q('aside.rv-info')!
    const scroll = aside.querySelector('.rv-info-scroll')
    const foot = aside.querySelector('.rv-info-foot')
    const editBtn = aside.querySelector('.rv-edit')
    const lookBtn = aside.querySelector('.rv-lookbtn')
    expect(scroll).not.toBeNull()
    expect(foot).not.toBeNull()
    expect(editBtn).not.toBeNull()
    expect(lookBtn).not.toBeNull()
    expect(scroll!.contains(q('input[aria-label="Title"]'))).toBe(true)
    expect(scroll!.contains(q('.rv-grid'))).toBe(true)
    expect(scroll!.contains(editBtn!)).toBe(false)
    expect(foot!.contains(editBtn!)).toBe(true)
    expect(foot!.contains(lookBtn!)).toBe(true)

    const css = fs.readFileSync(path.join(__dirname, 'review.css'), 'utf8')
    expect(css).toMatch(/\.rv-info-scroll\s*\{[^}]*overflow:\s*auto/)
    expect(css).toMatch(/\.rv-info-foot\s*\{[^}]*flex:\s*none/)
    expect(css).toMatch(
      /@container rv \(min-width: 600px\)[\s\S]*\.rv-info\s*\{[^}]*overflow:\s*hidden/,
    )
    expect(css).toMatch(
      /@container rv \(min-width: 600px\)[\s\S]*\.rv-info-scroll\s*\{[^}]*flex:\s*1 1 0%/,
    )
  })

  it('#42: clears Undo and closes open export results when address changes to another recording', async () => {
    const baseClips = [
      {
        id: 'Stream 2026-11-20 20-00.mkv',
        name: 'Stream 2026-11-20 20-00',
        kind: 'recording',
        ext: 'mkv',
        size: 1000,
        modified: 1000,
        has_captions: false,
      },
      {
        id: 'Stream 2026-11-24 20-00.mkv',
        name: 'Stream 2026-11-24 20-00',
        kind: 'recording',
        ext: 'mkv',
        size: 1000,
        modified: 2000,
        has_captions: false,
      },
    ]
    const baseReels: ReelSummary[] = [
      {
        id: 'reel-new-1',
        rev: 1,
        title: 'New stream moment 1',
        dur: 15_000,
        keep: null,
        why: [{ kind: 'loud', label: 'You got loud' }],
        score: 90,
        source: { clip: 'Stream 2026-11-24 20-00.mkv', at: 10_000 },
        exported: null,
        updated: 2500,
      },
      {
        id: 'reel-new-2',
        rev: 1,
        title: 'New stream moment 2',
        dur: 18_000,
        keep: null,
        why: [{ kind: 'chat_spike', label: 'Chat spiked' }],
        score: 80,
        source: { clip: 'Stream 2026-11-24 20-00.mkv', at: 30_000 },
        exported: null,
        updated: 2400,
      },
      {
        id: 'reel-other-1',
        rev: 1,
        title: 'Other stream moment',
        dur: 20_000,
        keep: null,
        why: [{ kind: 'chat_spike', label: 'Chat spiked' }],
        score: 85,
        source: { clip: 'Stream 2026-11-20 20-00.mkv', at: 20_000 },
        exported: null,
        updated: 1500,
      },
    ]
    const docFor = (summary: ReelSummary): Reel => ({
      ...summary,
      doc: {
        v: 1,
        title: summary.title,
        hashtags: [],
        canvas: { w: 1080, h: 1920, fps: 60 },
        style: null,
        media: { rec: { kind: 'clip', ref: summary.source!.clip } },
        main: [
          {
            id: 's1',
            media: 'rec',
            cam: null,
            in: 0,
            out: summary.dur,
            speed: 1,
            volume: 100,
            layout: {
              kind: 'full',
              back: { kind: 'blur' },
              panes: [
                {
                  from: 'main',
                  crop: { x: 0, y: 0, w: 1, h: 1 },
                  dst: { x: 0, y: 656, w: 1080, h: 608 },
                  radius: 24,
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
      },
    })
    const decisionsAfterSwitch: string[] = []
    let trackDecisions = false
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        const [method, reqPath] = args
        if (method === 'GET' && reqPath === '/api/v1/clips') {
          return {
            folder: '/Users/demo/Movies/Ferrocast',
            ffmpeg_ready: true,
            youtube_connected: false,
            clips: baseClips,
          }
        }
        if (method === 'GET' && reqPath === '/api/v1/reels') {
          return {
            ffmpeg_ready: true,
            speech_ready: true,
            essentials_ready: true,
            reels: baseReels,
          }
        }
        if (
          method === 'GET' &&
          /^\/api\/v1\/reels\/(reel-new-1|reel-new-2|reel-other-1)$/.test(reqPath)
        ) {
          const id = reqPath.split('/').pop()!
          return docFor(baseReels.find((r) => r.id === id)!)
        }
        if (method === 'GET' && /^\/api\/v1\/reels\/[^/]+\/proxy$/.test(reqPath)) {
          return { media: { rec: { from: 0, to: 60_000, w: 1920, h: 1080 } } }
        }
        if (method === 'GET' && /^\/api\/v1\/reels\/[^/]+\/thumbnail$/.test(reqPath)) {
          return { image: 'data:image/svg+xml;utf8,thumb' }
        }
        if (method === 'GET' && /^\/api\/v1\/clips\/[^/]+$/.test(reqPath)) {
          return {
            duration_ms: 120_000,
            width: 1920,
            height: 1080,
            has_audio: true,
            has_video: true,
          }
        }
        if (method === 'POST' && reqPath.endsWith('/decision')) {
          if (trackDecisions) decisionsAfterSwitch.push(reqPath)
          const id = reqPath.split('/')[4]!
          const target = baseReels.find((r) => r.id === id)
          if (target) {
            target.keep = (args[2] as { keep: boolean | null }).keep
            return { ...target }
          }
        }
        if (method === 'POST' && reqPath.endsWith('/export')) {
          return {
            id: 'job_exp_42',
            kind: 'export',
            state: 'running',
            progress: 0.2,
            label: 'Export',
            error: null,
          }
        }
        return request(...args)
      }) as typeof client.request
    })

    await waitFor(() => current() === 'reel-new-1', 'first recording opens')
    await click(exact('Keep'))
    await waitFor(() => current() === 'reel-new-2')
    expect(q<HTMLButtonElement>('[aria-label="Undo"]')!.disabled).toBe(false)

    await click(exact('Export 1'))
    await waitFor(() => !!q('[aria-label="Exported reels"]'), 'export screen opens')

    trackDecisions = true
    await act(async () => {
      location.hash = '#/reels?reel=reel-other-1'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })

    await waitFor(
      () => !q('[aria-label="Exported reels"]') && current() === 'reel-other-1',
      'export screen closes and other recording opens',
    )
    expect(q<HTMLSelectElement>('select[aria-label="Recording"]')!.value).toBe(
      'Stream 2026-11-20 20-00.mkv',
    )
    expect(q<HTMLButtonElement>('[aria-label="Undo"]')!.disabled).toBe(true)

    await key('u')
    await settle()
    expect(decisionsAfterSwitch).toEqual([])
  })

  it('#43: Back from editor goes to the reel recording, or start page when gone, without breaking list history', async () => {
    let clipsList = [
      {
        id: 'Stream 2026-11-20 20-00.mkv',
        name: 'Stream 2026-11-20 20-00',
        kind: 'recording',
        ext: 'mkv',
        size: 1000,
        modified: 1000,
        has_captions: false,
      },
      {
        id: 'Stream 2026-11-24 20-00.mkv',
        name: 'Stream 2026-11-24 20-00',
        kind: 'recording',
        ext: 'mkv',
        size: 1000,
        modified: 2000,
        has_captions: false,
      },
      {
        id: 'Finished Old.mp4',
        name: 'Finished Old',
        kind: 'edit',
        ext: 'mp4',
        size: 500,
        modified: 1500,
        has_captions: false,
      },
    ]
    let reelsList: ReelSummary[] = [
      {
        id: 'reel-new-1',
        rev: 1,
        title: 'New stream moment 1',
        dur: 15_000,
        keep: null,
        why: [{ kind: 'loud', label: 'You got loud' }],
        score: 90,
        source: { clip: 'Stream 2026-11-24 20-00.mkv', at: 10_000 },
        exported: null,
        updated: 2500,
      },
      {
        id: 'reel-other-1',
        rev: 1,
        title: 'Other stream moment',
        dur: 20_000,
        keep: null,
        why: [{ kind: 'chat_spike', label: 'Chat spiked' }],
        score: 85,
        source: { clip: 'Stream 2026-11-20 20-00.mkv', at: 20_000 },
        exported: 'Finished Old.mp4',
        updated: 1500,
      },
      {
        id: 'reel-orphan',
        rev: 1,
        title: 'Standalone edit reel',
        dur: 10_000,
        keep: null,
        why: [{ kind: 'manual', label: 'Cut' }],
        score: 50,
        source: null,
        exported: null,
        updated: 1000,
      },
    ]

    const docFor = (summary: ReelSummary): Reel => ({
      ...summary,
      doc: {
        v: 1,
        title: summary.title,
        hashtags: [],
        canvas: { w: 1080, h: 1920, fps: 60 },
        style: null,
        media: { rec: { kind: 'clip', ref: summary.source?.clip ?? 'Finished Old.mp4' } },
        main: [
          {
            id: 's1',
            media: 'rec',
            cam: null,
            in: 0,
            out: summary.dur,
            speed: 1,
            volume: 100,
            layout: {
              kind: 'full',
              back: { kind: 'blur' },
              panes: [
                {
                  from: 'main',
                  crop: { x: 0, y: 0, w: 1, h: 1 },
                  dst: { x: 0, y: 656, w: 1080, h: 608 },
                  radius: 24,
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
      },
    })

    const installHandlers = (client: FerroClient) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        const [method, reqPath] = args
        if (method === 'GET' && reqPath === '/api/v1/clips') {
          return {
            folder: '/Users/demo/Movies/Ferrocast',
            ffmpeg_ready: true,
            youtube_connected: false,
            clips: clipsList,
          }
        }
        if (method === 'GET' && reqPath === '/api/v1/reels') {
          return {
            ffmpeg_ready: true,
            speech_ready: true,
            essentials_ready: true,
            reels: reelsList,
          }
        }
        if (
          method === 'GET' &&
          /^\/api\/v1\/reels\/(reel-new-1|reel-other-1|reel-orphan)$/.test(reqPath)
        ) {
          const id = reqPath.split('/').pop()!
          const found = reelsList.find((r) => r.id === id)
          if (found) return docFor(found)
          throw new ApiError(404, 'not_found', "That reel isn't there any more.", null)
        }
        if (method === 'GET' && /^\/api\/v1\/reels\/[^/]+\/proxy$/.test(reqPath)) {
          return { media: { rec: { from: 0, to: 60_000, w: 1920, h: 1080 } } }
        }
        if (method === 'GET' && /^\/api\/v1\/reels\/[^/]+\/thumbnail$/.test(reqPath)) {
          return { image: 'data:image/svg+xml;utf8,thumb' }
        }
        if (method === 'GET' && /^\/api\/v1\/clips\/[^/]+$/.test(reqPath)) {
          return {
            duration_ms: 120_000,
            width: 1920,
            height: 1080,
            has_audio: true,
            has_video: true,
          }
        }
        if (method === 'GET' && /^\/api\/v1\/clips\/[^/]+\/captions$/.test(reqPath)) {
          return { cues: [] }
        }
        return request(...args)
      }) as typeof client.request
    }

    function RouteHost() {
      const r = useRoute()
      if (r.name === 'studio') return <Studio section={r.section} />
      if (r.name === 'reels') {
        return <Reels id={r.id} {...(r.resources ? { resources: true } : {})} />
      }
      return null
    }

    // 1. Direct address `#/reels/reel-other-1` -> Back goes to `Stream 2026-11-20 20-00.mkv`, not default `Stream 2026-11-24 20-00.mkv`.
    location.hash = '#/reels/reel-other-1'
    await mount({}, installHandlers, <RouteHost />)
    await waitFor(() => !!q('[data-editor-shell]'), 'editor opens for reel-other-1')
    await click(button(document.body, 'Back to reels'))
    await waitFor(() => current() === 'reel-other-1', 'back lands on reel-other-1')
    expect(location.hash).toBe('#/reels')
    expect(q<HTMLSelectElement>('select[aria-label="Recording"]')!.value).toBe(
      'Stream 2026-11-20 20-00.mkv',
    )

    // 2. Previously viewed default recording + Clip window "Open in editor" -> Back still goes to reel's own recording,
    //    while normal browser Back from `#/studio/clips` still returns to Clips.
    await act(async () => {
      const sel = q<HTMLSelectElement>('select[aria-label="Recording"]')!
      sel.value = 'Stream 2026-11-24 20-00.mkv'
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await waitFor(() => current() === 'reel-new-1', 'default recording selected')

    await act(async () => {
      location.hash = '#/studio/clips'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await waitFor(() => !!button(document.body, /Finished Old/), 'clips list renders')
    await click(button(document.body, /Finished Old/))
    await waitFor(() => !!button(document.body, 'Open in editor'), 'clip dialog opens')
    await click(button(document.body, 'Open in editor'))
    await waitFor(() => !!q('[data-editor-shell]'), 'editor opens from clip window')
    expect(location.hash).toBe('#/reels/reel-other-1')

    // Browser Back returns cleanly to `#/studio/clips`.
    await act(async () => {
      location.hash = '#/studio/clips'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await waitFor(
      () => !!button(document.body, /Finished Old/),
      'browser back returns to clips list',
    )

    // Opening from clip window again and clicking editor Back lands on reel-other-1's recording, not Stream 2026-11-24.
    await click(button(document.body, /Finished Old/))
    await waitFor(() => !!button(document.body, 'Open in editor'), 'clip dialog opens again')
    await click(button(document.body, 'Open in editor'))
    await waitFor(() => !!q('[data-editor-shell]'), 'editor opens again')
    await click(button(document.body, 'Back to reels'))
    await waitFor(() => current() === 'reel-other-1', 'editor Back lands on reel-other-1')
    expect(q<HTMLSelectElement>('select[aria-label="Recording"]')!.value).toBe(
      'Stream 2026-11-20 20-00.mkv',
    )

    // 3. When that recording is gone (reel deleted / source missing), Back goes to the Reels start page (default recording).
    await act(async () => {
      location.hash = '#/reels/reel-other-1'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await waitFor(() => !!q('[data-editor-shell]'), 'editor opens before deletion')
    clipsList = clipsList.filter((c) => c.id !== 'Stream 2026-11-20 20-00.mkv')
    reelsList = reelsList.filter((r) => r.id !== 'reel-other-1')
    await click(button(document.body, 'Back to reels'))
    await waitFor(
      () => current() === 'reel-new-1',
      'falls back to Reels start page when recording is gone',
    )
    expect(q<HTMLSelectElement>('select[aria-label="Recording"]')!.value).toBe(
      'Stream 2026-11-24 20-00.mkv',
    )

    // Also when opening a standalone/no-source reel (or missing reel), Back clears any prior place and goes to Reels start page.
    await act(async () => {
      location.hash = '#/reels/reel-orphan'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await waitFor(() => !!q('[data-editor-shell]'), 'editor opens orphan reel')
    await click(button(document.body, 'Back to reels'))
    await waitFor(() => current() === 'reel-new-1', 'orphan reel Back goes to Reels start page')
    expect(q<HTMLSelectElement>('select[aria-label="Recording"]')!.value).toBe(
      'Stream 2026-11-24 20-00.mkv',
    )

    // Missing (404) reel -> Reels button clears place and lands on Reels start page.
    await act(async () => {
      location.hash = '#/reels/reel-missing'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await waitFor(() => !!q('[data-editor-error]'), 'editor error shows for missing reel')
    await click(button(q('[data-editor-error]')!, 'Reels'))
    await waitFor(() => current() === 'reel-new-1', 'missing reel Back goes to Reels start page')
    expect(location.hash).toBe('#/reels')
    expect(q<HTMLSelectElement>('select[aria-label="Recording"]')!.value).toBe(
      'Stream 2026-11-24 20-00.mkv',
    )
  })
})
