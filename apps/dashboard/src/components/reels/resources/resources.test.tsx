// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { offlineError, type FerroClient, type PackView } from '@ferrocast/api'
import type { DemoEngine, DemoOptions } from '@ferrocast/api/demo'
import {
  button,
  click,
  mountDemo,
  pageText,
  waitFor,
  type Mounted,
} from '../../../lib/test-harness'
import { countText, Resources } from './resources'

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
  document.body.innerHTML = ''
})

const mount = async (
  opts: DemoOptions = {},
  prepare?: (client: FerroClient, engine: DemoEngine) => void,
) => (m = await mountDemo(<Resources />, { clipStepMs: 5, ...opts }, prepare))

const row = (id: string) => document.querySelector<HTMLElement>(`[data-pack="${id}"]`)
const ready = () => waitFor(() => !!row('essentials'), 'packs')

async function give(files: File[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, 'files', { configurable: true, value: files })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const installed = (id: string) =>
  /Remove$/.test(row(id)!.querySelector('.rs-do')!.textContent!) &&
  !button(row(id)!, /^(Install|Update|Try again)/)

const shipped = resolve(
  __dirname,
  '../../../../../../../ferrocast/crates/engine/assets/reels/packs.json',
)
it.skipIf(!existsSync(shipped))('says what is in every pack the app ships with', () => {
  const { packs } = JSON.parse(readFileSync(shipped, 'utf8')) as { packs: PackView[] }
  for (const p of packs)
    expect(countText(p.counts), p.id).toMatch(/^\d+ (font|sound|sticker|overlay|look)/)
})

describe('Resources', () => {
  it('lists the packs with size, counts and what is used', async () => {
    await mount()
    await ready()
    expect(row('essentials')!.textContent).toContain('6 fonts, 40 sounds, 24 stickers, 8 looks')
    expect(row('essentials')!.textContent).toContain('42')
    expect(button(row('essentials')!, 'Install')).toBeNull()
    expect(row('memes')!.textContent).toContain('Update')
    expect(pageText()).toMatch(/60(\.0)?\sMB used/)
    expect(countText({ fonts: 1 })).toBe('1 font')
  })

  it('shows progress, and installs all the rest', async () => {
    await mount({ clipStepMs: 100 })
    await ready()
    await click(button(document.body, 'Install all'))
    await waitFor(() => !!row('stickers')!.querySelector('[role="progressbar"]'))
    await waitFor(
      () => ['memes', 'stickers', 'frames'].every((id) => installed(id)),
      'all installed',
      12_000,
    )
    expect(button(document.body, 'Install all')).toBeNull()
  }, 20_000)

  it('says what went wrong with a download and tries again', async () => {
    await mount({}, (_, e) => void (e.reels.packFails = true))
    await ready()
    await click(button(row('frames')!, 'Install'))
    await waitFor(() => row('frames')!.textContent!.includes("The download didn't finish."))
    expect(row('frames')!.textContent).toContain('Check your internet connection')
    await click(button(row('frames')!, 'Try again'))
    await waitFor(() => installed('frames'), 'installed', 5000)
  })

  it('removes a pack', async () => {
    await mount()
    await ready()
    await click(button(row('essentials')!, 'Remove'))
    await waitFor(() => !installed('essentials'))
  })

  it('adds the user’s own files, by button and by dropping, and refuses other types', async () => {
    await mount()
    await waitFor(() => pageText().includes('Drop files here'))
    await give([new File(['x'], 'logo.png')])
    await waitFor(() => pageText().includes('logo.png'))
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [new File(['x'], 'boom.ogg')] } })
    await act(async () => void document.querySelector('.rs-mine')!.dispatchEvent(drop))
    await waitFor(() => pageText().includes('boom.ogg'))
    await give([new File(['x'], 'page.html')])
    await waitFor(() => pageText().includes('"page.html" isn\'t a type Ferrocast can use.'))
    expect(pageText()).toContain('Use a video, a picture, a sound or a font.')
  })

  it('removes a file, and says why when a reel uses it', async () => {
    await mount()
    await waitFor(() => pageText().includes('Drop files here'))
    await give([new File(['x'], 'logo.png')])
    await waitFor(() => !!button(document.body, 'Remove logo.png'))
    await click(button(document.body, 'Remove logo.png'))
    await waitFor(() => pageText().includes('Drop files here'))
    await give([new File(['x'], 'used.png')])
    await waitFor(() => !!button(document.body, 'Remove used.png'))
    const real = m!.client.request.bind(m!.client)
    m!.client.request = (async (...args: Parameters<typeof real>) => {
      if (args[0] === 'DELETE') {
        const { ApiError } = await import('@ferrocast/api')
        throw new ApiError(409, 'file_in_use', '"used.png" is used in the reel "Gate".', null)
      }
      return real(...args)
    }) as typeof real
    await click(button(document.body, 'Remove used.png'))
    await waitFor(() => pageText().includes('is used in the reel "Gate"'))
    expect(button(document.body, 'Remove used.png')).not.toBeNull()
  })

  it('shows a loading state until the packs arrive', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[1].endsWith('/reels/packs')) await gate
        return request(...args)
      }) as typeof client.request
    })
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(row('essentials')).toBeNull()
    await act(async () => release())
    await ready()
  })

  it('has an offline state with Try again', async () => {
    let down = true
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (down && args[1].endsWith('/reels/packs')) throw offlineError()
        return request(...args)
      }) as typeof client.request
    })
    await waitFor(() => pageText().includes("Can't reach Ferrocast."))
    down = false
    await click(button(document.body, /try again|retry/i))
    await ready()
  })

  it('matches packs by exact label rather than substring (#10)', async () => {
    let packsLoads = 0
    let proStarted = false
    await mount({ clipStepMs: 40 }, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && args[1].endsWith('/reels/packs')) {
          packsLoads++
          return {
            packs: [
              {
                id: 'sfx',
                name: 'SFX',
                description: 'Base',
                size_mb: 5,
                counts: { sound: 2 },
                licences: ['CC0-1.0'],
                assets: [],
                state: 'available',
                samples: [],
              },
              {
                id: 'sfx-pro',
                name: 'SFX Pro',
                description: 'Pro',
                size_mb: 10,
                counts: { sound: 4 },
                licences: ['CC0-1.0'],
                assets: [],
                state: 'available',
                samples: [],
              },
            ],
            used_mb: 0,
          }
        }
        if (args[0] === 'POST' && args[1].endsWith('/reels/packs/sfx-pro')) {
          proStarted = true
          return {
            id: 'pack_pro_1',
            kind: 'pack',
            state: 'running',
            progress: 0.4,
            label: 'Install SFX Pro',
            error: null,
          }
        }
        if (args[0] === 'GET' && args[1].endsWith('/clips/jobs') && proStarted) {
          return {
            jobs: [
              {
                id: 'pack_pro_1',
                kind: 'pack',
                state: 'running',
                progress: 0.4,
                label: 'Install SFX Pro',
                error: null,
              },
            ],
          }
        }
        return request(...args)
      }) as typeof client.request
    })
    await waitFor(() => !!row('sfx-pro'))
    expect(packsLoads).toBe(1)
    await click(button(row('sfx-pro')!, 'Install'))
    await waitFor(() => !!row('sfx-pro')!.querySelector('[role="progressbar"]'))
    expect(row('sfx')!.querySelector('[role="progressbar"]')).toBeNull()
  })

  it('reloads packs when returning while an install job finishes (#10)', async () => {
    let packsLoads = 0
    let jobDone = false
    await mount({ clipStepMs: 15 }, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && args[1].endsWith('/reels/packs')) packsLoads++
        if (args[0] === 'GET' && args[1].endsWith('/clips/jobs')) {
          return {
            jobs: [
              {
                id: 'j_running_pack',
                kind: 'pack',
                state: jobDone ? 'done' : 'running',
                progress: jobDone ? 1 : 0.5,
                label: 'Game frames',
                error: null,
              },
            ],
          }
        }
        return request(...args)
      }) as typeof client.request
    })
    await ready()
    await waitFor(() => !!row('frames')!.querySelector('[role="progressbar"]'))
    const loadsBeforeDone = packsLoads
    jobDone = true
    await waitFor(() => packsLoads > loadsBeforeDone, 'reload packs on returning job finish')
  })

  it('keeps drop highlight on nested dragleave, queues concurrent drops, aggregates errors, and hides file input (#19)', async () => {
    const releases: (() => void)[] = []
    await mount({}, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'POST' && args[1].endsWith('/reels/media')) {
          const form = args[3] as FormData | undefined
          const f = form?.get('file')
          const name = f instanceof File ? f.name : ''
          if (name.startsWith('bad')) {
            const { ApiError } = await import('@ferrocast/api')
            throw new ApiError(415, 'bad_type', `"${name}" rejected.`, null)
          }
          await new Promise<void>((r) => releases.push(r))
        }
        return request(...args)
      }) as typeof client.request
    })
    await waitFor(() => pageText().includes('Drop files here'))

    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
    expect(input.getAttribute('aria-hidden')).toBe('true')

    // Nested dragenter/dragleave with relatedTarget: null should keep data-over="true"
    const zone = document.querySelector<HTMLElement>('.rs-mine')!
    await act(async () => {
      zone.dispatchEvent(new Event('dragenter', { bubbles: true, cancelable: true }))
      zone.dispatchEvent(new Event('dragenter', { bubbles: true, cancelable: true }))
      const leave = new Event('dragleave', { bubbles: true, cancelable: true })
      Object.defineProperty(leave, 'relatedTarget', { value: null })
      zone.dispatchEvent(leave)
    })
    expect(zone.getAttribute('data-over')).toBe('true')

    // Drop batch 1 (good1.png, holds) then drop batch 2 (good2.png, holds) while batch 1 active
    const drop1 = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop1, 'dataTransfer', {
      value: { files: [new File(['a'], 'good1.png')] },
    })
    await act(async () => void zone.dispatchEvent(drop1))
    expect(zone.getAttribute('data-over')).toBeNull()
    await waitFor(() => releases.length === 1)

    const drop2 = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop2, 'dataTransfer', {
      value: { files: [new File(['b'], 'good2.png')] },
    })
    await act(async () => void zone.dispatchEvent(drop2))
    await act(async () => releases.shift()!())
    await waitFor(() => releases.length === 1)
    expect(button(zone, 'Add files')!.hasAttribute('disabled')).toBe(true)
    await act(async () => releases.shift()!())
    await waitFor(() => !button(zone, 'Add files')!.hasAttribute('disabled'))

    // Multi-file failure aggregates errors for all bad files
    await give([new File(['1'], 'bad1.png'), new File(['2'], 'bad2.png')])
    await waitFor(() => !!zone.querySelector('[role="alert"]'))
    const alert = zone.querySelector('[role="alert"]')!.textContent!
    expect(alert).toContain('bad1.png')
    expect(alert).toContain('bad2.png')
  })

  it('shows retry error UI and re-attempts pack reload after connectivity recovers when post-install reload fails (#26)', async () => {
    let packsGetCount = 0
    let packsShouldFail = false
    let jobDone = false
    let framesInstalled = false

    await mount({ clipStepMs: 15 }, (client) => {
      const request = client.request.bind(client)
      client.request = (async (...args: Parameters<typeof request>) => {
        if (args[0] === 'GET' && args[1].endsWith('/reels/packs')) {
          packsGetCount++
          if (packsShouldFail) throw offlineError()
          const res = (await request(...args)) as {
            packs: { id: string; state: string }[]
            used_bytes: number
          }
          if (framesInstalled) {
            return {
              ...res,
              packs: res.packs.map((p) => (p.id === 'frames' ? { ...p, state: 'installed' } : p)),
            }
          }
          return res
        }
        if (args[0] === 'GET' && args[1].endsWith('/clips/jobs')) {
          return {
            jobs: [
              {
                id: 'j_post_fail',
                kind: 'pack',
                state: jobDone ? 'done' : 'running',
                progress: jobDone ? 1 : 0.5,
                label: 'Game frames',
                error: null,
              },
            ],
          }
        }
        return request(...args)
      }) as typeof client.request
    })

    await ready()
    await waitFor(() => !!row('frames')!.querySelector('[role="progressbar"]'))

    // Post-install reload fails while packs.data is already populated
    const loadsBefore = packsGetCount
    packsShouldFail = true
    framesInstalled = true
    jobDone = true

    await waitFor(() => packsGetCount > loadsBefore, 'failed reload attempted on job done')
    await waitFor(
      () =>
        !!document
          .querySelector('[aria-labelledby="rs-packs"]')
          ?.textContent?.includes('Try again'),
      'retry button shown in Packs section even with stale data',
    )

    // Restoring connectivity automatically retries unconfirmed reload without requiring Try again click
    packsShouldFail = false
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => installed('frames'), 'pack reloads cleanly on recovery')
  })
})
