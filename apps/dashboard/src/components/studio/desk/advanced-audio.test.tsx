// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineAudio } from '@ferrocast/api'
import { useLive } from '../../../lib/store'
import { DeskProvider, type Desk } from './common'
import { AdvancedAudio, isVodSafeTracks, toggleVodSafeTracks } from './advanced-audio'

HTMLDialogElement.prototype.showModal = function showModal() {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close = function close() {
  this.removeAttribute('open')
}
HTMLElement.prototype.scrollIntoView ??= () => {}

const makeAudio = (over: Partial<EngineAudio> = {}): EngineAudio => ({
  name: 'Spotify',
  kind: 'coreaudio_output_capture',
  channel: null,
  volume_db: -8,
  muted: false,
  monitor: 'off',
  tracks: [1, 2, 3, 4, 5, 6],
  ...over,
})

describe('isVodSafeTracks and toggleVodSafeTracks', () => {
  it('detects Track 1 present and Track 2 excluded', () => {
    expect(isVodSafeTracks([1, 2, 3, 4, 5, 6])).toBe(false)
    expect(isVodSafeTracks([1, 3, 4, 5, 6])).toBe(true)
    expect(isVodSafeTracks([1])).toBe(true)
    expect(isVodSafeTracks([2])).toBe(false)
    expect(isVodSafeTracks(undefined)).toBe(false)
  })

  it('toggles Track 2 out while keeping Track 1 enabled, and restores Track 2 when turned off', () => {
    expect(toggleVodSafeTracks([1, 2, 3, 4, 5, 6], true)).toEqual([1, 3, 4, 5, 6])
    expect(toggleVodSafeTracks([1, 2], true)).toEqual([1])
    expect(toggleVodSafeTracks([2], true)).toEqual([1])
    expect(toggleVodSafeTracks([], true)).toEqual([1])
    expect(toggleVodSafeTracks(undefined, true)).toEqual([1, 3, 4, 5, 6])

    expect(toggleVodSafeTracks([1, 3, 4, 5, 6], false)).toEqual([1, 2, 3, 4, 5, 6])
    expect(toggleVodSafeTracks([1], false)).toEqual([1, 2])
  })

  it('respects custom twitch_vod_track values (e.g. Track 6)', () => {
    expect(isVodSafeTracks([1, 2, 3, 4, 5, 6], 6)).toBe(false)
    expect(isVodSafeTracks([1, 2, 3, 4, 5], 6)).toBe(true)
    expect(toggleVodSafeTracks([1, 2, 3, 4, 5, 6], true, 6)).toEqual([1, 2, 3, 4, 5])
    expect(toggleVodSafeTracks([1, 2, 3, 4, 5], false, 6)).toEqual([1, 2, 3, 4, 5, 6])
  })
})

describe('AdvancedAudio Keep out of VOD', () => {
  let host: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    host = document.body.appendChild(document.createElement('div'))
    useLive.setState({ conn: { client: {} } as never })
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    host.remove()
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
  })

  async function mount(
    opts: {
      list?: EngineAudio[]
      twitchVodTrack?: number
      setAudio?: ReturnType<typeof vi.fn>
      setStudioSettings?: ReturnType<typeof vi.fn>
      goLive?: Desk['goLive']
    } = {},
  ) {
    let list = opts.list ?? [makeAudio()]
    const openSettings = vi.fn()
    const api = {
      audio: vi.fn(async () => list),
      setAudio: opts.setAudio ?? vi.fn(async () => undefined),
      setStudioSettings:
        opts.setStudioSettings ?? vi.fn(async () => ({ settings: {}, restart: null })),
    }
    const deskAudio = {
      data: list,
      set: vi.fn((fn: (l: EngineAudio[] | null) => EngineAudio[]) => {
        list = fn(list)
        deskAudio.data = list
      }),
      reload: vi.fn(),
    }
    const desk = {
      api,
      scenes: { data: { current: 'Main', scenes: [{ name: 'Main' }] } },
      scene: 'Main',
      canvas: 'main' as const,
      pictureScenes: [{ name: 'Main' }],
      pictureCurrent: 'Main',
      allScenes: [{ name: 'Main' }],
      items: { data: [], set: vi.fn(), reload: vi.fn() },
      audio: deskAudio,
      kinds: { data: { inputs: [], filters: [], transitions: [], encoders: [], outputs: [] } },
      prefs: {
        data:
          opts.twitchVodTrack !== undefined
            ? { twitch_vod_track: opts.twitchVodTrack }
            : { twitch_vod_track: 2 },
        set: vi.fn(),
        reload: vi.fn(),
      },
      goLive: opts.goLive,
      refresh: vi.fn(),
      openSettings,
    } as unknown as Desk

    await act(async () => {
      root = createRoot(host)
      root.render(
        <DeskProvider value={desk}>
          <AdvancedAudio focus="Spotify" onClose={() => undefined} />
        </DeskProvider>,
      )
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    return { api, desk, openSettings }
  }

  it('toggles Track 2 with one click and updates optimistic desk audio', async () => {
    const { api, desk } = await mount()
    expect(document.body.textContent).toContain(
      'Turn on to keep this sound live on Track 1 and out of Twitch VOD Track 2.',
    )

    const sw = document.body.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Keep Spotify out of VOD"]',
    )!
    expect(sw.getAttribute('aria-checked')).toBe('false')

    await act(async () => {
      sw.click()
    })

    expect(api.setAudio).toHaveBeenCalledWith('Spotify', { tracks: [1, 3, 4, 5, 6] })
    expect(desk.audio.set).toHaveBeenCalled()
    expect(sw.getAttribute('aria-checked')).toBe('true')
    expect(document.body.querySelector('[data-vod-safe]')).not.toBeNull()

    await act(async () => {
      sw.click()
    })
    expect(api.setAudio).toHaveBeenLastCalledWith('Spotify', { tracks: [1, 2, 3, 4, 5, 6] })
  })

  it('shows calm hint and 1-click Track 2 enable when VOD track setting is off', async () => {
    const { api } = await mount({
      list: [makeAudio({ tracks: [1, 3, 4, 5, 6] })],
      twitchVodTrack: 0,
    })

    const hint = document.body.querySelector('[data-vod-track-hint]')
    expect(hint).not.toBeNull()

    const enableBtn = [...document.body.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Turn on Track 2',
    )!
    await act(async () => {
      enableBtn.click()
    })
    expect(api.setStudioSettings).toHaveBeenCalledWith({ twitch_vod_track: 2 })
  })

  it('uses Track 6 when twitch_vod_track is 6', async () => {
    const { api } = await mount({
      list: [makeAudio({ tracks: [1, 2, 3, 4, 5, 6] })],
      twitchVodTrack: 6,
    })
    expect(document.body.textContent).toContain(
      'Turn on to keep this sound live on Track 1 and out of Twitch VOD Track 6.',
    )
    const sw = document.body.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Keep Spotify out of VOD"]',
    )!
    await act(async () => {
      sw.click()
    })
    expect(api.setAudio).toHaveBeenCalledWith('Spotify', { tracks: [1, 2, 3, 4, 5] })
  })

  it('shows "VOD track off" badge when twitch_vod_track is 0', async () => {
    await mount({
      list: [makeAudio({ tracks: [1, 3, 4, 5, 6] })],
      twitchVodTrack: 0,
    })
    const badge = document.body.querySelector('[data-vod-safe]')
    expect(badge?.textContent).toBe('VOD track off')
  })

  it('hides Twitch VOD hint on non-Twitch setups', async () => {
    await mount({
      list: [makeAudio({ tracks: [1, 3, 4, 5, 6] })],
      twitchVodTrack: 0,
      goLive: {
        destinations: [{ kind: 'youtube', canvas: 'main', enabled: true }],
      } as unknown as Desk['goLive'],
    })
    expect(document.body.querySelector('[data-vod-track-hint]')).toBeNull()
  })

  it('rolls back optimistic track toggle when sendAudio fails', async () => {
    const setAudio = vi.fn(async () => {
      throw new Error('boom')
    })
    const { desk } = await mount({ setAudio })
    const sw = document.body.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="Keep Spotify out of VOD"]',
    )!
    expect(sw.getAttribute('aria-checked')).toBe('false')
    await act(async () => {
      sw.click()
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(desk.audio.reload).toHaveBeenCalled()
  })

  it('shows restart notice returned by Turn on Track 2', async () => {
    const setStudioSettings = vi.fn(async () => ({
      settings: { twitch_vod_track: 2 },
      restart: 'The Twitch VOD sound track changes on your next stream.',
    }))
    await mount({
      list: [makeAudio({ tracks: [1, 3, 4, 5, 6] })],
      twitchVodTrack: 0,
      setStudioSettings,
    })
    const enableBtn = [...document.body.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Turn on Track 2',
    )!
    await act(async () => {
      enableBtn.click()
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(document.body.querySelector('[data-vod-track-hint]')?.textContent).toContain(
      'The Twitch VOD sound track changes on your next stream.',
    )
  })
})
