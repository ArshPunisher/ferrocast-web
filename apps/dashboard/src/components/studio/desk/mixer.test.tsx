// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineAudio, EngineItem, EngineLoudnessReading, EngineStats } from '@ferrocast/api'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../../../lib/store'
import { createDeskStatsStore, DeskProvider, sendAudio, type Desk } from './common'
import {
  AudioDock,
  loudnessStatus,
  removeConfirmCopy,
  resolveRemoveTarget,
  type ConfirmRemoveTarget,
} from './mixer'

let dockHeaderRenders = 0
vi.mock('./layout', () => ({
  DockHeader: ({ title, actions }: { title?: React.ReactNode; actions?: React.ReactNode }) => {
    dockHeaderRenders += 1
    return (
      <header>
        <span>{title ?? 'Audio'}</span>
        {actions}
      </header>
    )
  },
}))

HTMLDialogElement.prototype.showModal = function showModal() {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close = function close() {
  this.removeAttribute('open')
}

const makeAudio = (over: Partial<EngineAudio> = {}): EngineAudio => ({
  name: 'Mic',
  kind: 'coreaudio_input_capture',
  channel: null,
  volume_db: -4,
  muted: false,
  monitor: 'off',
  active: true,
  ...over,
})

const makeItem = (over: Partial<EngineItem> = {}): EngineItem => ({
  id: 10,
  name: 'Mic',
  kind: 'coreaudio_input_capture',
  visible: true,
  locked: false,
  audio: true,
  group: false,
  blend: 'normal',
  scale_filter: 'off',
  children: [],
  ...over,
})

describe('resolveRemoveTarget and removeConfirmCopy', () => {
  it('removes an Everywhere sound from one picture, and says whether the other keeps it', () => {
    const base = { scene: 'Main', items: [], selected: null, ownerScenes: [] }
    // On both pictures (a 3.8.2 channel has no switches): taken off one, the other keeps it.
    const both = makeAudio({ name: 'Mic', channel: 3, global_main: true, global_vertical: true })
    const onMain = resolveRemoveTarget({ ...base, audio: both })
    expect(onMain).toEqual({ mode: 'global', audio: both, side: 'main', keeps: true, scoped: true })
    const onTall = resolveRemoveTarget({ ...base, audio: both, side: 'vertical' })
    expect(onTall).toEqual({
      mode: 'global',
      audio: both,
      side: 'vertical',
      keeps: true,
      scoped: true,
    })
    expect(removeConfirmCopy(onTall as ConfirmRemoveTarget, false)).toEqual({
      title: 'Remove Mic from the vertical picture?',
      description:
        'It stops playing in the vertical picture; the main picture keeps it. Press Undo to bring it back.',
    })
    // Only on main: removing it there leaves it nowhere, so it is deleted.
    const mainOnly = makeAudio({
      name: 'Mic',
      channel: 3,
      global_main: true,
      global_vertical: false,
    })
    const last = resolveRemoveTarget({ ...base, audio: mainOnly })
    expect(last).toEqual({
      mode: 'global',
      audio: mainOnly,
      side: 'main',
      keeps: false,
      scoped: true,
    })
    expect(removeConfirmCopy(last as ConfirmRemoveTarget, true)).toEqual({
      title: 'Remove Mic from the main picture?',
      description:
        'Nothing else uses it, so it is deleted. Press Undo to bring it back with its volume and filters. Viewers will stop hearing it right away.',
    })
    // A scene of the other picture shows it: it is kept there (asked of its scenes by the mixer).
    expect(resolveRemoveTarget({ ...base, audio: mainOnly, keeps: true })).toMatchObject({
      keeps: true,
    })
  })

  it('takes a global sound of an older app off both pictures, and keeps nothing', () => {
    const old = makeAudio({ name: 'Mic', channel: 3 })
    const base = { scene: 'Main', items: [], selected: null, ownerScenes: [] }
    expect(resolveRemoveTarget({ ...base, audio: old, side: 'vertical' })).toEqual({
      mode: 'global',
      audio: old,
      side: 'vertical',
      keeps: false,
      scoped: false,
    })
  })

  it('treats a global sound as an ordinary one on the picture it is not Everywhere on', () => {
    // Main-only Everywhere, shown by a vertical scene: on the vertical side it comes out of that scene.
    const mic = makeAudio({ name: 'Mic', channel: 3, global_main: true, global_vertical: false })
    const items = [makeItem({ id: 4, name: 'Mic', kind: 'coreaudio_input_capture' })]
    expect(
      resolveRemoveTarget({
        audio: mic,
        scene: 'Tall',
        items,
        selected: null,
        ownerScenes: ['Tall'],
        side: 'vertical',
      }),
    ).toEqual({ mode: 'scene', audio: mic, scene: 'Tall', itemId: 4 })
  })

  it('resolves current-scene audio-only and video+audio sources with distinct copy', () => {
    const audioOnly = makeAudio({ name: 'Music', kind: 'coreaudio_output_capture' })
    const camAudio = makeAudio({ name: 'Capture Card', kind: 'av_capture_input_v2' })
    const items = [
      makeItem({ id: 1, name: 'Music', kind: 'coreaudio_output_capture' }),
      makeItem({ id: 2, name: 'Capture Card', kind: 'av_capture_input_v2' }),
    ]
    const t1 = resolveRemoveTarget({
      audio: audioOnly,
      scene: 'Main',
      items,
      selected: null,
      ownerScenes: ['Main'],
    })
    expect(t1).toEqual({ mode: 'scene', audio: audioOnly, scene: 'Main', itemId: 1 })
    expect(removeConfirmCopy(t1 as Extract<typeof t1, { mode: 'scene' }>, false)).toEqual({
      title: 'Remove Music from Main?',
      description: 'Other scenes keep it. Press Undo to bring it back.',
    })

    const t2 = resolveRemoveTarget({
      audio: camAudio,
      scene: 'Main',
      items,
      selected: null,
      ownerScenes: ['Main'],
    })
    expect(t2).toEqual({ mode: 'scene', audio: camAudio, scene: 'Main', itemId: 2 })
    expect(removeConfirmCopy(t2 as Extract<typeof t2, { mode: 'scene' }>, false)).toEqual({
      title: 'Remove Capture Card from Main?',
      description:
        'This removes both its picture and sound from Main. Use Hide to keep it in the scene.',
    })
  })

  it('resolves grouped items in the current scene', () => {
    const child = makeItem({ id: 42, name: 'Guest Mic', kind: 'ffmpeg_source' })
    const grp = makeItem({ id: 40, name: 'Guests', kind: 'group', group: true, children: [child] })
    const res = resolveRemoveTarget({
      audio: makeAudio({ name: 'Guest Mic', kind: 'ffmpeg_source' }),
      scene: 'Main',
      items: [grp],
      selected: 42,
      ownerScenes: ['Main'],
    })
    expect(res).toMatchObject({ mode: 'scene', scene: 'Main', itemId: 42 })
  })

  it('handles All-tab single other scene, All-tab multi-scene, and nested-scene fallback', () => {
    const bgm = makeAudio({ name: 'BGM', kind: 'ffmpeg_source' })
    expect(
      resolveRemoveTarget({
        audio: bgm,
        scene: 'Main',
        items: [],
        selected: null,
        ownerScenes: ['Gameplay'],
      }),
    ).toEqual({ mode: 'lookup_scene', audio: bgm, scene: 'Gameplay' })

    expect(
      resolveRemoveTarget({
        audio: bgm,
        scene: 'Main',
        items: [],
        selected: null,
        ownerScenes: ['Gameplay'],
        otherItems: [makeItem({ id: 88, name: 'BGM', kind: 'ffmpeg_source' })],
      }),
    ).toEqual({ mode: 'scene', audio: bgm, scene: 'Gameplay', itemId: 88 })

    expect(
      resolveRemoveTarget({
        audio: bgm,
        scene: 'Main',
        items: [],
        selected: null,
        ownerScenes: ['Gameplay', 'BRB'],
      }),
    ).toEqual({ mode: 'drawer', audio: bgm, scenes: ['Gameplay', 'BRB'] })

    const nestedOnly = [makeItem({ id: 5, name: 'BGM Scene', kind: 'scene', audio: false })]
    expect(
      resolveRemoveTarget({
        audio: bgm,
        scene: 'Main',
        items: nestedOnly,
        selected: null,
        ownerScenes: ['BGM Scene'],
      }),
    ).toEqual({ mode: 'lookup_scene', audio: bgm, scene: 'BGM Scene' })

    expect(
      resolveRemoveTarget({
        audio: bgm,
        scene: 'Main',
        items: nestedOnly,
        selected: null,
        ownerScenes: [],
      }),
    ).toEqual({ mode: 'drawer', audio: bgm, scenes: [] })
  })
})

describe('AudioDock row and strip Remove', () => {
  let host: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    localStorage.removeItem('fc-studio-mixer')
    host = document.body.appendChild(document.createElement('div'))
    useLive.setState({ conn: { client: {} } as never })
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    host.remove()
    document.body.innerHTML = ''
    localStorage.removeItem('fc-studio-mixer')
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
  })

  async function flush() {
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  function makeDesk(opts: {
    audioList: EngineAudio[]
    items?: EngineItem[]
    editing?: string | null
    live?: boolean
    api?: Record<string, unknown>
    canvas?: 'main' | 'vertical'
    /** Scenes of each picture, for the lookup of what the other picture still plays. */
    wide?: string[]
    tall?: string[]
  }) {
    const edit = vi.fn()
    const refresh = vi.fn()
    const bumpUndone = vi.fn()
    const api = {
      audio: vi.fn(async () => opts.audioList),
      items: vi.fn(async () => opts.items ?? []),
      sources: vi.fn(async () => []),
      levels: vi.fn(async () => ({})),
      setAudio: vi.fn(async () => undefined),
      setChannel: vi.fn(async () => undefined),
      editItem: vi.fn(async () => undefined),
      undo: vi.fn(async () => ({ done: 'Remove', undo: null, redo: null })),
      pasteFilters: vi.fn(async () => undefined),
      rename: vi.fn(async () => undefined),
      ...opts.api,
    }
    const statsStore = createDeskStatsStore()
    if (opts.live) {
      statsStore.set({
        stream: { active: true, reconnecting: false, bytes: 0, frames: 0, dropped: 0, error: null },
      } as unknown as EngineStats)
    }
    const desk = {
      api,
      scenes: {
        data: {
          current: 'Main',
          scenes: (opts.wide ?? []).map((name) => ({ name })),
          ...(opts.tall ? { vertical: { scenes: opts.tall.map((name) => ({ name })) } } : {}),
        },
        set: vi.fn(),
        reload: vi.fn(),
      },
      scene: 'Main',
      canvas: opts.canvas ?? 'main',
      pictureScenes: [{ name: 'Main' }, { name: 'Gameplay' }, { name: 'BRB' }],
      pictureCurrent: 'Main',
      allScenes: [{ name: 'Main' }, { name: 'Gameplay' }, { name: 'BRB' }],
      items: { data: opts.items ?? [], set: vi.fn(), reload: vi.fn() },
      audio: { data: opts.audioList, set: vi.fn(), reload: vi.fn() },
      kinds: { data: { inputs: [], filters: [], transitions: [], encoders: [], outputs: [] } },
      prefs: { data: {} },
      refresh,
      undone: 0,
      bumpUndone,
      selected: null,
      select: vi.fn(),
      also: [],
      pickMore: vi.fn(),
      pickSet: vi.fn(),
      itemMenu: { current: null },
      editing: opts.editing ?? null,
      edit,
      editTab: null,
      adding: null,
      setAdding: vi.fn(),
      stats: null,
      setStats: statsStore.set,
      clip: null,
      setClip: vi.fn(),
      filterClip: null,
      setFilterClip: vi.fn(),
      screens: { data: [] },
      openSettings: vi.fn(),
    } as unknown as Desk
    return { desk, api, edit, refresh, bumpUndone, statsStore }
  }

  async function mountAudio(desk: Desk, statsStore: ReturnType<typeof createDeskStatsStore>) {
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <DeskProvider value={desk} statsStore={statsStore}>
          <AudioDock />
        </DeskProvider>,
      )
    })
    await flush()
  }

  it('places danger Remove at the bottom of the row menu and strip menu, and confirms + undoes global device removal', async () => {
    localStorage.setItem(
      'fc-studio-mixer',
      JSON.stringify({
        vertical: false,
        locked: ['Mic'],
        hidden: [],
        decay: 'fast',
        activeOnly: false,
      }),
    )
    const mic = makeAudio({ name: 'Mic', channel: 3, global_main: true, global_vertical: true })
    const { desk, api, edit, refresh, bumpUndone, statsStore } = makeDesk({
      audioList: [mic],
      editing: 'Mic',
      live: true,
      tall: ['Tall'],
    })
    await mountAudio(desk, statsStore)

    const moreBtn = host.querySelector('button[aria-label="More for Mic"]') as HTMLButtonElement
    expect(moreBtn).not.toBeNull()
    await act(async () => moreBtn.click())

    const menu = document.querySelector('[role="menu"][aria-label="Mic"]') as HTMLElement
    expect(menu).not.toBeNull()
    const entries = [...menu.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]')]
    const last = entries[entries.length - 1] as HTMLElement
    expect(last.textContent).toContain('Remove')
    expect(last.className).toContain('text-danger')
    expect(last.previousElementSibling?.getAttribute('role')).toBe('separator')

    await act(async () => last.click())
    await flush()

    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement
    expect(dialog).not.toBeNull()
    expect(dialog.textContent).toContain('Remove Mic from the main picture?')
    expect(dialog.textContent).toContain('the vertical picture keeps it')
    expect(dialog.textContent).toContain('Viewers of that picture will stop hearing it right away.')

    const removeBtn = [...dialog.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Remove',
    )!
    await act(async () => removeBtn.click())
    await flush()

    expect(api.setChannel).toHaveBeenCalledWith(3, null, { from: 'main' })
    expect(edit).toHaveBeenCalledWith(null)
    expect(refresh).toHaveBeenCalled()
    // Volume lock preference stays intact so Undo restores it.
    expect(JSON.parse(localStorage.getItem('fc-studio-mixer')!).locked).toContain('Mic')

    const undoToast = currentToasts().find((t) => t.action?.label === 'Undo')
    expect(undoToast).toBeDefined()
    const runUndo = undoToast?.action?.run
    expect(runUndo).toBeTypeOf('function')
    if (!runUndo) throw new Error('Expected Undo toast action to define run')
    await act(async () => runUndo())
    await flush()
    expect(api.undo).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(bumpUndone).toHaveBeenCalledTimes(1)
  })

  it('removes an Everywhere sound from the vertical picture only, and says the main one keeps it', async () => {
    const mic = makeAudio({ name: 'Mic', channel: 3, global_main: true, global_vertical: true })
    const { desk, api, statsStore } = makeDesk({ audioList: [mic], canvas: 'vertical' })
    await mountAudio(desk, statsStore)
    await act(async () =>
      (host.querySelector('button[aria-label="More for Mic"]') as HTMLButtonElement).click(),
    )
    const menu = document.querySelector('[role="menu"][aria-label="Mic"]') as HTMLElement
    const rm = [...menu.querySelectorAll('[role="menuitem"]')].find((el) =>
      el.textContent?.includes('Remove'),
    ) as HTMLElement
    await act(async () => rm.click())
    await flush()
    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement
    expect(dialog.textContent).toContain('Remove Mic from the vertical picture?')
    expect(dialog.textContent).toContain('the main picture keeps it')
    const go = [...dialog.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Remove',
    )!
    await act(async () => go.click())
    await flush()
    expect(api.setChannel).toHaveBeenCalledWith(3, null, { from: 'vertical' })
  })

  it('has nothing to keep on a vertical picture that is off, so it is deleted from both', async () => {
    const mic = makeAudio({ name: 'Mic', channel: 3, global_main: true, global_vertical: true })
    const { api, desk, statsStore } = makeDesk({ audioList: [mic] })
    await mountAudio(desk, statsStore)
    await act(async () =>
      (host.querySelector('button[aria-label="More for Mic"]') as HTMLButtonElement).click(),
    )
    const menu = document.querySelector('[role="menu"][aria-label="Mic"]') as HTMLElement
    const rm = [...menu.querySelectorAll('[role="menuitem"]')].find((el) =>
      el.textContent?.includes('Remove'),
    ) as HTMLElement
    await act(async () => rm.click())
    await flush()
    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement
    expect(dialog.textContent).toContain('Nothing else uses it, so it is deleted')
    const go = [...dialog.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Remove',
    )!
    await act(async () => go.click())
    await flush()
    // Off every picture (no `from`): a hidden vertical switch must not keep it alive.
    expect(api.setChannel).toHaveBeenCalledWith(3, null, undefined)
  })

  it('says the sound is deleted when no other picture plays it, and not when a scene there shows it', async () => {
    const mic = makeAudio({ name: 'Mic', channel: 3, global_main: false, global_vertical: true })
    const ask = async (shownOnMain: boolean) => {
      const { desk, statsStore } = makeDesk({
        audioList: [mic],
        canvas: 'vertical',
        wide: ['Main'],
        tall: ['Tall'],
        api: {
          audio: vi.fn(async (_s: string, c?: string) =>
            c === 'main' || !c ? (shownOnMain ? [mic] : []) : [mic],
          ),
        },
      })
      await mountAudio(desk, statsStore)
      await act(async () =>
        (host.querySelector('button[aria-label="More for Mic"]') as HTMLButtonElement).click(),
      )
      const menu = document.querySelector('[role="menu"][aria-label="Mic"]') as HTMLElement
      const rm = [...menu.querySelectorAll('[role="menuitem"]')].find((el) =>
        el.textContent?.includes('Remove'),
      ) as HTMLElement
      await act(async () => rm.click())
      await flush()
      return (document.querySelector('[role="alertdialog"]') as HTMLElement).textContent ?? ''
    }
    expect(await ask(false)).toContain('Nothing else uses it, so it is deleted')
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    host = document.body.appendChild(document.createElement('div'))
    expect(await ask(true)).toContain('the main picture keeps it')
  })

  it('removes a scene video+audio source via editItem with picture warning, and removes from vertical strip', async () => {
    localStorage.setItem(
      'fc-studio-mixer',
      JSON.stringify({ vertical: true, locked: [], hidden: [], decay: 'fast', activeOnly: false }),
    )
    const cam = makeAudio({ name: 'Capture Card', kind: 'av_capture_input_v2', channel: null })
    const { desk, api, statsStore } = makeDesk({
      audioList: [cam],
      items: [makeItem({ id: 77, name: 'Capture Card', kind: 'av_capture_input_v2' })],
    })
    await mountAudio(desk, statsStore)

    const stripBtn = host.querySelector(
      'button[aria-label="More for Capture Card"]',
    ) as HTMLButtonElement
    await act(async () => stripBtn.click())
    const menu = document.querySelector('[role="menu"][aria-label="Capture Card"]') as HTMLElement
    const rmItem = [...menu.querySelectorAll('[role="menuitem"]')].find((el) =>
      el.textContent?.includes('Remove'),
    ) as HTMLElement
    await act(async () => rmItem.click())
    await flush()

    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement
    expect(dialog.textContent).toContain('Remove Capture Card from Main?')
    expect(dialog.textContent).toContain(
      'This removes both its picture and sound from Main. Use Hide to keep it in the scene.',
    )

    const removeBtn = [...dialog.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Remove',
    )!
    await act(async () => removeBtn.click())
    await flush()

    expect(api.editItem).toHaveBeenCalledWith('Main', 77, 'remove')
    expect(currentToasts().some((t) => t.action?.label === 'Undo')).toBe(true)
  })

  it('opens the Sound drawer tab when removing an All-tab multi-scene source, and surfaces API errors via toast', async () => {
    const bgm = makeAudio({ name: 'BGM', kind: 'ffmpeg_source', channel: null })
    const { desk, api, edit, statsStore } = makeDesk({
      audioList: [],
      items: [],
      api: {
        audio: vi.fn(async (sc: string) => (sc === 'Main' ? [] : [bgm])),
        sources: vi.fn(async () => [
          { name: 'BGM', kind: 'ffmpeg_source', scenes: ['Gameplay', 'BRB'] },
        ]),
      },
    })
    await mountAudio(desk, statsStore)

    const allOpt = [...host.querySelectorAll('label')].find((l) => l.textContent?.trim() === 'All')
    await act(async () => allOpt?.click())
    await flush()

    const moreBtn = host.querySelector('button[aria-label="More for BGM"]') as HTMLButtonElement
    await act(async () => moreBtn.click())
    const menu = document.querySelector('[role="menu"][aria-label="BGM"]') as HTMLElement
    const rmItem = [...menu.querySelectorAll('[role="menuitem"]')].find((el) =>
      el.textContent?.includes('Remove'),
    ) as HTMLElement
    await act(async () => rmItem.click())
    await flush()

    expect(edit).toHaveBeenCalledWith('BGM', 'sound')
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()

    // Error toast on failed single-scene removal
    const errMic = makeAudio({ name: 'FailMic', kind: 'coreaudio_input_capture', channel: null })
    const failDesk = makeDesk({
      audioList: [errMic],
      items: [makeItem({ id: 9, name: 'FailMic', kind: 'coreaudio_input_capture' })],
      api: {
        editItem: vi.fn(async () => {
          throw new Error('Engine locked')
        }),
      },
    })
    await act(async () =>
      root!.render(
        <DeskProvider value={failDesk.desk} statsStore={failDesk.statsStore}>
          <AudioDock />
        </DeskProvider>,
      ),
    )
    await flush()

    const failMore = host.querySelector(
      'button[aria-label="More for FailMic"]',
    ) as HTMLButtonElement
    await act(async () => failMore.click())
    const failMenu = document.querySelector('[role="menu"][aria-label="FailMic"]') as HTMLElement
    const failRm = [...failMenu.querySelectorAll('[role="menuitem"]')].find((el) =>
      el.textContent?.includes('Remove'),
    ) as HTMLElement
    await act(async () => failRm.click())
    await flush()
    const confirmBtn = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent?.trim() === 'Remove',
    ) as HTMLButtonElement
    await act(async () => confirmBtn.click())
    await flush()

    expect(currentToasts().some((t) => t.tone === 'error')).toBe(true)
    expect(currentToasts().some((t) => t.action?.label === 'Undo')).toBe(false)
    expect(api.editItem).not.toHaveBeenCalled()
    // Failed confirm keeps the dialog open for retry or cancel instead of closing early.
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull()
  })

  it('guards rapid Remove lookup clicks and avoids 1 Hz re-renders on unrelated EngineStats updates', async () => {
    let resolveSources!: (v: { name: string; kind: string; scenes: string[] }[]) => void
    const pendingSources = new Promise<{ name: string; kind: string; scenes: string[] }[]>((r) => {
      resolveSources = r
    })
    const bgm = makeAudio({ name: 'BGM', kind: 'ffmpeg_source', channel: null })
    const { desk, api, statsStore } = makeDesk({
      audioList: [bgm],
      items: [],
      api: {
        sources: vi.fn(() => pendingSources),
      },
    })
    dockHeaderRenders = 0
    await mountAudio(desk, statsStore)
    const initialRenders = dockHeaderRenders

    // Unrelated 1 Hz stats updates (cpu/fps/bytes) must not re-render AudioDock.
    await act(async () => {
      statsStore.set({
        stream: {
          active: false,
          reconnecting: false,
          bytes: 100,
          frames: 10,
          dropped: 0,
          error: null,
        },
        engine: { cpu: 12, fps: 60 },
      } as unknown as EngineStats)
    })
    await act(async () => {
      statsStore.set({
        stream: {
          active: false,
          reconnecting: false,
          bytes: 200,
          frames: 20,
          dropped: 0,
          error: null,
        },
        engine: { cpu: 18, fps: 60 },
      } as unknown as EngineStats)
    })
    expect(dockHeaderRenders).toBe(initialRenders)

    // Rapid Remove triggers only one api.sources() lookup while in flight.
    for (let i = 0; i < 2; i++) {
      const moreBtn = host.querySelector('button[aria-label="More for BGM"]') as HTMLButtonElement
      await act(async () => moreBtn.click())
      const menu = document.querySelector('[role="menu"][aria-label="BGM"]') as HTMLElement
      const rmItem = [...menu.querySelectorAll('[role="menuitem"]')].find((el) =>
        el.textContent?.includes('Remove'),
      ) as HTMLElement
      await act(async () => rmItem.click())
    }
    expect(api.sources).toHaveBeenCalledTimes(1)
    resolveSources([{ name: 'BGM', kind: 'ffmpeg_source', scenes: ['Gameplay', 'BRB'] }])
    await flush()
  })

  it('scopes locked/hidden mixer preferences per collectionId and keeps a gap between Mute and Hear in Strip mode', async () => {
    const mic = makeAudio({ name: 'Mic' })
    const { desk: deskA, statsStore: statsA } = makeDesk({ audioList: [mic] })
    Object.assign(deskA as unknown as Record<string, unknown>, {
      collectionId: 'col-a',
      collectionKey: 1,
    })
    localStorage.setItem(
      'fc-studio-mixer:col-a',
      JSON.stringify({
        vertical: true,
        locked: ['Mic'],
        hidden: [],
        decay: 'fast',
        activeOnly: false,
      }),
    )
    await mountAudio(deskA, statsA)

    const lockSliderA = host.querySelector('[role="slider"][aria-label="Mic volume"]')
    expect(lockSliderA?.getAttribute('aria-disabled')).toBe('true')

    // Mute and Hear buttons in vertical Strip mode sit in a spaced container (gap-1, never fused).
    const muteBtn = host.querySelector('button[aria-label="Mute Mic"]')
    expect(muteBtn?.parentElement?.className).toMatch(/\bgap-(1|1\.5|2)\b/)

    // Switching to Collection B must NOT inherit Collection A's locked/hidden channels.
    const { desk: deskB, statsStore: statsB } = makeDesk({ audioList: [mic] })
    Object.assign(deskB as unknown as Record<string, unknown>, {
      collectionId: 'col-b',
      collectionKey: 2,
    })
    await act(async () =>
      root!.render(
        <DeskProvider value={deskB} statsStore={statsB}>
          <AudioDock />
        </DeskProvider>,
      ),
    )
    await flush()

    const sliderB = host.querySelector('[role="slider"][aria-label="Mic volume"]')
    expect(sliderB).not.toBeNull()
    expect(sliderB!.getAttribute('aria-disabled')).not.toBe('true')
  })
})

describe("the vertical picture's mixer", () => {
  it("sends a vertical volume and mute to the vertical mix and the rest as the sound's own", async () => {
    const setAudio = vi.fn(async () => undefined)
    const api = { setAudio } as never
    await sendAudio(
      api,
      'Mic',
      { volume_db: -6, muted: true, balance: 0.2, tracks: [2] },
      'vertical',
    )
    expect(setAudio.mock.calls).toEqual([
      ['Mic', { canvas: 'vertical', volume_db: -6, muted: true }],
      ['Mic', { balance: 0.2, tracks: [2] }],
    ])
    setAudio.mockClear()
    await sendAudio(api, 'Mic', { muted: false }, 'vertical')
    expect(setAudio.mock.calls).toEqual([['Mic', { canvas: 'vertical', muted: false }]])
    setAudio.mockClear()
    await sendAudio(api, 'Mic', { monitor: 'only_me' }, 'vertical')
    expect(setAudio.mock.calls).toEqual([['Mic', { monitor: 'only_me' }]])
    setAudio.mockClear()
    await sendAudio(api, 'Mic', { volume_db: -3, balance: 0.4 }, 'main')
    expect(setAudio.mock.calls).toEqual([['Mic', { volume_db: -3, balance: 0.4 }]])
  })
})

describe('AudioDock on the vertical picture', () => {
  let host: HTMLDivElement
  let root: Root | null = null
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    localStorage.removeItem('fc-studio-mixer')
    host = document.body.appendChild(document.createElement('div'))
    useLive.setState({ conn: { client: {} } as never })
  })
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    host.remove()
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
  })

  async function mount(canvas: 'main' | 'vertical') {
    const api = {
      audio: vi.fn(async () => [makeAudio({ name: 'Mic', channel: 3 })]),
      items: vi.fn(async () => []),
      sources: vi.fn(async () => []),
      levels: vi.fn(async () => ({})),
      setAudio: vi.fn(async () => undefined),
    }
    const statsStore = createDeskStatsStore()
    const desk = {
      api,
      scenes: { data: { current: 'Main', scenes: [] }, set: vi.fn(), reload: vi.fn() },
      scene: 'Tall',
      canvas,
      pictureScenes: [{ name: 'Tall' }, { name: 'Tall 2' }],
      pictureCurrent: 'Tall',
      allScenes: [{ name: 'Tall' }, { name: 'Tall 2' }],
      items: { data: [], set: vi.fn(), reload: vi.fn() },
      audio: { data: [makeAudio({ name: 'Mic', channel: 3 })], set: vi.fn(), reload: vi.fn() },
      kinds: { data: { inputs: [], filters: [], transitions: [], encoders: [], outputs: [] } },
      prefs: { data: {} },
      refresh: vi.fn(),
      undone: 0,
      bumpUndone: vi.fn(),
      selected: null,
      select: vi.fn(),
      also: [],
      itemMenu: { current: null },
      editing: null,
      edit: vi.fn(),
      editTab: null,
      adding: null,
      setAdding: vi.fn(),
      stats: null,
      setStats: statsStore.set,
      openSettings: vi.fn(),
    } as unknown as Desk
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <DeskProvider value={desk} statsStore={statsStore}>
          <AudioDock />
        </DeskProvider>,
      )
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    return { api }
  }

  it("moves the vertical mix's mute and meters, not the main ones", async () => {
    const { api } = await mount('vertical')
    expect(api.levels).toHaveBeenCalledWith(['Mic'], 'fast', 'vertical')
    const mute = host.querySelector('button[aria-label="Mute Mic"]') as HTMLButtonElement
    await act(async () => mute.click())
    expect(api.setAudio).toHaveBeenCalledTimes(1)
    expect(api.setAudio).toHaveBeenCalledWith('Mic', { canvas: 'vertical', muted: true })
  })

  it('leaves the main picture as it was', async () => {
    const { api } = await mount('main')
    expect(api.levels).toHaveBeenCalledWith(['Mic'], 'fast')
    const mute = host.querySelector('button[aria-label="Mute Mic"]') as HTMLButtonElement
    await act(async () => mute.click())
    expect(api.setAudio).toHaveBeenCalledWith('Mic', { muted: true })
  })
})

describe('AudioDock with the vertical picture on', () => {
  let host: HTMLDivElement
  let root: Root | null = null
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    localStorage.removeItem('fc-studio-mixer')
    host = document.body.appendChild(document.createElement('div'))
    useLive.setState({ conn: { client: {} } as never })
  })
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    host.remove()
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
  })

  // Main scenes: "Main" (Mic, Music). Vertical scenes: "Tall" (Mic, Chat). The Mic is in both.
  const lists: Record<string, EngineAudio[]> = {
    'Main:main': [
      makeAudio({ name: 'Mic', volume_db: -4 }),
      makeAudio({ name: 'Music', volume_db: -10 }),
    ],
    'Tall:vertical': [
      makeAudio({ name: 'Mic', volume_db: -4, vertical_linked: true }),
      makeAudio({ name: 'Chat', volume_db: -8, vertical_linked: false }),
    ],
  }

  async function mount(opts: {
    canvas: 'main' | 'vertical'
    verticalOn?: boolean
    cut?: boolean
    here?: EngineAudio[]
    stale?: boolean
  }) {
    const verticalOn = opts.verticalOn ?? true
    const api = {
      audio: vi.fn(async (scene: string, canvas?: 'main' | 'vertical') => {
        const hit = lists[`${scene}:${canvas ?? 'main'}`]
        return (hit ?? []).map((x) => ({ ...x }))
      }),
      items: vi.fn(async () => []),
      sources: vi.fn(async () => []),
      levels: vi.fn(async () => ({})),
      setAudio: vi.fn(async () => undefined),
    }
    const statsStore = createDeskStatsStore()
    const here =
      opts.here ??
      (opts.canvas === 'vertical' ? lists['Tall:vertical']! : lists['Main:main']!).map((x) => ({
        ...x,
      }))
    const desk = {
      api,
      scenes: {
        data: {
          current: 'Main',
          scenes: [{ name: 'Main' }],
          ...(verticalOn
            ? {
                vertical: {
                  current: 'Tall',
                  width: 1080,
                  height: 1920,
                  scenes: [{ name: 'Tall' }],
                },
              }
            : {}),
        },
        set: vi.fn(),
        reload: vi.fn(),
      },
      scene: opts.canvas === 'vertical' ? 'Tall' : 'Main',
      canvas: opts.canvas,
      pictureScenes: opts.canvas === 'vertical' ? [{ name: 'Tall' }] : [{ name: 'Main' }],
      pictureCurrent: opts.canvas === 'vertical' ? 'Tall' : 'Main',
      allScenes: [{ name: 'Main' }, { name: 'Tall' }],
      items: { data: [], set: vi.fn(), reload: vi.fn() },
      audio: { data: here, set: vi.fn(), reload: vi.fn() },
      kinds: { data: { inputs: [], filters: [], transitions: [], encoders: [], outputs: [] } },
      prefs: { data: {} },
      refresh: vi.fn(),
      undone: 0,
      bumpUndone: vi.fn(),
      selected: null,
      select: vi.fn(),
      also: [],
      itemMenu: { current: null },
      editing: null,
      edit: vi.fn(),
      editTab: null,
      adding: null,
      setAdding: vi.fn(),
      stats: null,
      setStats: statsStore.set,
      openSettings: vi.fn(),
      goLive: {
        cut: { source: opts.cut ? 'cut' : 'canvas' },
        destinations: [{ id: 'yt', canvas: 'vertical', enabled: true }],
      },
    } as unknown as Desk
    root = createRoot(host)
    const render = async (d: Desk) => {
      await act(async () => {
        root!.render(
          <DeskProvider value={d} statsStore={statsStore}>
            <AudioDock />
          </DeskProvider>,
        )
      })
      await act(async () => {
        await Promise.resolve()
        await Promise.resolve()
      })
    }
    await render(desk)
    return { api, desk, render }
  }

  const buttons = (label: string) => [
    ...host.querySelectorAll<HTMLButtonElement>(`button[aria-label="${label}"]`),
  ]
  const allTab = async () => {
    const b = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (x) => x.textContent === 'All' || x.getAttribute('aria-pressed') !== null,
    )
    const seg = host.querySelector<HTMLElement>('[aria-label="Which sounds"] button:last-child')
    await act(async () => (seg ?? b)!.click())
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  it('shows the vertical scene’s sounds on the vertical side, not the main scenes’ (rules 4, 5)', async () => {
    await mount({ canvas: 'vertical' })
    expect(buttons('Mute Mic')).toHaveLength(1)
    expect(buttons('Mute Chat')).toHaveLength(1)
    expect(buttons('Mute Music')).toHaveLength(0)
    expect(host.querySelector('[data-mix="main"]')).toBeNull()
  })

  it('shows the main scenes’ sounds on the wide side, with no link icons (rule 5)', async () => {
    await mount({ canvas: 'main' })
    expect(buttons('Mute Music')).toHaveLength(1)
    expect(buttons('Mute Chat')).toHaveLength(0)
    expect(host.querySelector('[data-vertical-link]')).toBeNull()
  })

  it('lists All as a Main and a Vertical group; a sound in both is in both with its own fader (rule 6)', async () => {
    const { api } = await mount({ canvas: 'main' })
    await allTab()
    const groups = [...host.querySelectorAll<HTMLElement>('[data-mix]')]
    expect(groups.map((g) => g.dataset.mix)).toEqual(['main', 'vertical'])
    expect(groups[0]!.querySelector('h3')!.textContent).toBe('Main')
    expect(groups[1]!.querySelector('h3')!.textContent).toBe('Vertical')
    const names = (g: HTMLElement) =>
      [...g.querySelectorAll('button[aria-label^="Mute "]')].map((b) =>
        b.getAttribute('aria-label'),
      )
    expect(names(groups[0]!)).toEqual(['Mute Mic', 'Mute Music'])
    expect(names(groups[1]!)).toEqual(['Mute Mic', 'Mute Chat'])
    // Each group reads its own mix's meters and sliders.
    expect(api.levels).toHaveBeenCalledWith(['Mic', 'Music'], 'fast')
    expect(api.levels).toHaveBeenCalledWith(['Mic', 'Chat'], 'fast', 'vertical')
    // Muting the Mic in the vertical group moves only that mix's mute.
    await act(async () =>
      groups[1]!.querySelector<HTMLButtonElement>('button[aria-label="Mute Mic"]')!.click(),
    )
    expect(api.setAudio).toHaveBeenCalledWith('Mic', { canvas: 'vertical', muted: true })
    const after = [...host.querySelectorAll<HTMLElement>('[data-mix]')]
    expect(after[0]!.querySelector('button[aria-label="Mute Mic"]')).not.toBeNull()
    expect(after[1]!.querySelector('button[aria-label="Unmute Mic"]')).not.toBeNull()
  })

  it('lists All as one flat list when the vertical picture is off (rule 13)', async () => {
    await mount({ canvas: 'main', verticalOn: false })
    await allTab()
    expect(host.querySelector('[data-mix] h3')).toBeNull()
    expect(host.querySelector('[data-vertical-link]')).toBeNull()
    expect(buttons('Mute Mic')).toHaveLength(1)
  })

  it('shows a link icon per sound that says whether it follows main; a vertical move unlinks it, a click links it again (rule 7)', async () => {
    const { api, desk } = await mount({ canvas: 'vertical' })
    const mic = host.querySelector<HTMLButtonElement>('button[aria-label="Follow main for Mic"]')!
    const chat = host.querySelector<HTMLButtonElement>('button[aria-label="Follow main for Chat"]')!
    expect(mic.getAttribute('aria-pressed')).toBe('true')
    expect(mic.dataset.verticalLink).toBe('linked')
    expect(chat.getAttribute('aria-pressed')).toBe('false')
    expect(chat.dataset.verticalLink).toBe('unlinked')
    // Muting it on the vertical side unlinks it, shown at once (the list is the desk's).
    await act(async () =>
      host.querySelector<HTMLButtonElement>('button[aria-label="Mute Mic"]')!.click(),
    )
    expect(api.setAudio).toHaveBeenCalledWith('Mic', { canvas: 'vertical', muted: true })
    const set = (desk.audio.set as ReturnType<typeof vi.fn>).mock.calls[0]![0] as (
      l: EngineAudio[] | null,
    ) => EngineAudio[]
    const next = set(desk.audio.data)
    expect(next.find((x) => x.name === 'Mic')).toMatchObject({
      muted: true,
      vertical_linked: false,
    })
    expect(next.find((x) => x.name === 'Chat')).toMatchObject({ vertical_linked: false })
    // Clicking the unlinked one links it again, with no value (the main ones are copied back), and
    // the lists are read again for them.
    api.setAudio.mockClear()
    await act(async () => chat.click())
    expect(api.setAudio).toHaveBeenCalledWith('Chat', { canvas: 'vertical', vertical_linked: true })
    expect(desk.audio.reload).toHaveBeenCalled()
    // A linked one clicked unlinks it without changing a value.
    api.setAudio.mockClear()
    await act(async () => mic.click())
    expect(api.setAudio).toHaveBeenCalledWith('Mic', { canvas: 'vertical', vertical_linked: false })
  })

  it('moves a linked vertical sound with its main one in All, and not an unlinked one (rule 7)', async () => {
    await mount({ canvas: 'main' })
    await allTab()
    const main = () => [...host.querySelectorAll<HTMLElement>('[data-mix]')][0]!
    await act(async () =>
      main().querySelector<HTMLButtonElement>('button[aria-label="Mute Mic"]')!.click(),
    )
    const tall = [...host.querySelectorAll<HTMLElement>('[data-mix]')][1]!
    expect(tall.querySelector('button[aria-label="Unmute Mic"]')).not.toBeNull()
  })

  it('dims a muted sound’s meter on the vertical side like the main one (rule 9)', async () => {
    lists['Tall:vertical'] = [
      makeAudio({ name: 'Mic', muted: true, vertical_linked: false }),
      makeAudio({ name: 'Chat', vertical_linked: false }),
    ]
    try {
      await mount({ canvas: 'vertical' })
      const dimmed = (name: string) => {
        const row = host
          .querySelector<HTMLElement>(
            `button[aria-label="Mute ${name}"], button[aria-label="Unmute ${name}"]`,
          )!
          .closest('div.border-b')!
        return !!row.querySelector('.grayscale')
      }
      expect(dimmed('Mic')).toBe(true)
      expect(dimmed('Chat')).toBe(false)
    } finally {
      lists['Tall:vertical'] = [
        makeAudio({ name: 'Mic', volume_db: -4, vertical_linked: true }),
        makeAudio({ name: 'Chat', volume_db: -8, vertical_linked: false }),
      ]
    }
  })

  it('says “Uses main sound” on the vertical side only when its destinations are cut (rule 10)', async () => {
    await mount({ canvas: 'vertical', cut: true })
    expect(host.querySelector('[data-uses-main-sound]')).not.toBeNull()
    await act(async () => root?.unmount())
    root = null
    host.innerHTML = ''
    await mount({ canvas: 'vertical', cut: false })
    expect(host.querySelector('[data-uses-main-sound]')).toBeNull()
    await act(async () => root?.unmount())
    root = null
    host.innerHTML = ''
    // The wide side never says it.
    await mount({ canvas: 'main', cut: true })
    expect(host.querySelector('[data-uses-main-sound]')).toBeNull()
  })

  it('shows a sound the engine does not list as Not connected on the vertical side, as on the main one (rule 11)', async () => {
    const { api } = await mount({ canvas: 'vertical' })
    // The engine answers for Chat only: Mic has sent nothing (unplugged).
    api.levels.mockImplementation(
      async () =>
        ({
          Chat: { peak: [-30, -30], magnitude: [-35, -35] },
        }) as never,
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 120))
    })
    const lost = (name: string) =>
      !!host
        .querySelector(`button[aria-label="Mute ${name}"]`)
        ?.closest('div.border-b')
        ?.querySelector('[data-not-connected]')
    expect(lost('Mic')).toBe(true)
    expect(lost('Chat')).toBe(false)
  })

  it('says there is no sound yet on a vertical scene without one (rule 11)', async () => {
    await mount({ canvas: 'vertical', here: [] })
    expect(host.textContent).toContain('No sound here yet.')
  })

  it('keeps hearing a sound per sound: the Hear button is the sound’s own and goes as the main one (rule 12)', async () => {
    const { api } = await mount({ canvas: 'vertical' })
    expect(buttons('Hear Mic in your headphones')).toHaveLength(1)
    await act(async () => buttons('Hear Mic in your headphones')[0]!.click())
    expect(api.setAudio).toHaveBeenCalledWith('Mic', { monitor: 'me_and_stream' })
  })

  it('says “Uses main sound” above the mixing desk too (rule 10)', async () => {
    localStorage.setItem(
      'fc-studio-mixer',
      JSON.stringify({ vertical: true, locked: [], hidden: [], decay: 'fast', activeOnly: false }),
    )
    await mount({ canvas: 'vertical', cut: true })
    expect(host.querySelector('[data-uses-main-sound]')).not.toBeNull()
  })
})

describe('AudioDock broadcast loudness and VOD-safe', () => {
  let host: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    localStorage.removeItem('fc-studio-mixer')
    host = document.body.appendChild(document.createElement('div'))
    useLive.setState({ conn: { client: {} } as never })
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    host.remove()
    document.body.innerHTML = ''
    localStorage.removeItem('fc-studio-mixer')
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
  })

  async function flush() {
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
  }

  async function mountMixer(
    opts: {
      here?: EngineAudio[]
      api?: Record<string, unknown>
      twitchVodTrack?: number
    } = {},
  ) {
    let here = opts.here ?? [makeAudio({ name: 'Mic', tracks: [1, 2, 3, 4, 5, 6] })]
    const api = {
      audio: vi.fn(async () => here),
      items: vi.fn(async () => []),
      sources: vi.fn(async () => []),
      levels: vi.fn(async () => ({})),
      setAudio: vi.fn(async () => undefined),
      ...opts.api,
    }
    const statsStore = createDeskStatsStore()
    const audioRes = {
      data: here,
      set: vi.fn((fn: (l: EngineAudio[] | null) => EngineAudio[]) => {
        here = fn(here)
        audioRes.data = here
      }),
      reload: vi.fn(),
    }
    const desk = {
      api,
      scenes: {
        data: { current: 'Main', scenes: [{ name: 'Main' }] },
        set: vi.fn(),
        reload: vi.fn(),
      },
      scene: 'Main',
      canvas: 'main' as const,
      pictureScenes: [{ name: 'Main' }],
      pictureCurrent: 'Main',
      allScenes: [{ name: 'Main' }],
      items: { data: [], set: vi.fn(), reload: vi.fn() },
      audio: audioRes,
      kinds: { data: { inputs: [], filters: [], transitions: [], encoders: [], outputs: [] } },
      prefs: {
        data: opts.twitchVodTrack !== undefined ? { twitch_vod_track: opts.twitchVodTrack } : {},
        set: vi.fn(),
        reload: vi.fn(),
      },
      refresh: vi.fn(),
      openSettings: vi.fn(),
      edit: vi.fn(),
      setAdding: vi.fn(),
      select: vi.fn(),
      also: [],
      itemMenu: { current: null },
      screens: { data: [] },
    } as unknown as Desk

    await act(async () => {
      root = createRoot(host)
      root.render(
        <DeskProvider value={desk} statsStore={statsStore}>
          <AudioDock />
        </DeskProvider>,
      )
    })
    await flush()
    return { api, desk, statsStore }
  }

  it('classifies live broadcast loudness states with semantic tokens (never Molten)', () => {
    expect(loudnessStatus(undefined)).toMatchObject({ kind: 'silent', label: 'Silent' })
    expect(
      loudnessStatus({ short_term_lufs: -23.1, true_peak_db: -6.0, target_lufs: null, gain_db: 0 }),
    ).toMatchObject({ kind: 'quiet', label: 'Quiet (-23 LUFS)' })
    const ok = loudnessStatus({
      short_term_lufs: -14.2,
      true_peak_db: -1.4,
      target_lufs: -14,
      gain_db: 2.1,
    })
    expect(ok).toMatchObject({ kind: 'ok', label: 'On target (-14 LUFS)' })
    expect(ok.toneClass).toContain('text-ok')

    const hot = loudnessStatus({
      short_term_lufs: -8.3,
      true_peak_db: -0.4,
      target_lufs: null,
      gain_db: 0,
    })
    expect(hot).toMatchObject({ kind: 'hot', label: 'Hot (-8 LUFS)' })
    expect(hot.toneClass).toContain('text-warn')
    expect(hot.toneClass).not.toContain('molten')

    expect(
      loudnessStatus({ short_term_lufs: -70, true_peak_db: -70, target_lufs: null, gain_db: 0 }),
    ).toMatchObject({ kind: 'silent', label: 'Silent' })
    expect(
      loudnessStatus({ short_term_lufs: -85, true_peak_db: -80, target_lufs: null, gain_db: 0 }),
    ).toMatchObject({ kind: 'silent', label: 'Silent' })
    expect(
      loudnessStatus({ short_term_lufs: -14.1, true_peak_db: -0.5, target_lufs: -14, gain_db: 0 }),
    ).toMatchObject({ kind: 'hot', label: 'Peak hot (-0.5 dBTP)' })
    expect(
      loudnessStatus({ short_term_lufs: -14.1, true_peak_db: -0.9, target_lufs: -14, gain_db: 0 }),
    ).toMatchObject({ kind: 'ok', label: 'On target (-14 LUFS)' })
  })

  it('displays live loudness pill and toggles Broadcast level (-14 LUFS) with one click', async () => {
    let reading: EngineLoudnessReading = {
      short_term_lufs: -23.0,
      true_peak_db: -5.2,
      target_lufs: null,
      gain_db: 0,
    }
    const setAudioLoudness = vi.fn(async (target: number | null) => {
      reading = {
        short_term_lufs: target === -14 ? -14.1 : -23.0,
        true_peak_db: target === -14 ? -1.1 : -5.2,
        target_lufs: target,
        gain_db: target === -14 ? 8.9 : 0,
      }
      return reading
    })
    const { statsStore } = await mountMixer({
      api: { setAudioLoudness },
    })
    await act(async () => {
      statsStore.set({ engine: { loudness: reading } } as unknown as EngineStats)
    })

    const pill = host.querySelector<HTMLElement>('[data-loudness-pill]')!
    expect(pill.textContent).toBe('Quiet (-23 LUFS)')
    expect(pill.dataset.loudnessState).toBe('quiet')

    const toggleBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Broadcast level',
    )!
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false')

    await act(async () => {
      toggleBtn.click()
    })
    await flush()

    expect(setAudioLoudness).toHaveBeenCalledWith(-14)
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('[data-loudness-pill]')?.textContent).toBe('On target (-14 LUFS)')

    await act(async () => {
      toggleBtn.click()
    })
    await flush()

    expect(setAudioLoudness).toHaveBeenLastCalledWith(null)
    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false')
  })

  it('suppresses false VOD-safe pill when VOD track is off, shows it when enabled, and toggles Track 2', async () => {
    const { api } = await mountMixer({
      here: [
        makeAudio({ name: 'Mic', tracks: [1, 2, 3, 4, 5, 6] }),
        makeAudio({ name: 'Music', tracks: [1, 3, 4, 5, 6] }),
      ],
      twitchVodTrack: 0,
    })

    expect(host.querySelectorAll('[data-vod-safe]')).toHaveLength(0)
    expect(host.querySelector('[data-vod-track-hint]')).not.toBeNull()

    const moreMic = host.querySelector<HTMLButtonElement>('button[aria-label="More for Mic"]')!
    await act(async () => {
      moreMic.click()
    })
    const vodItem = [
      ...document.body.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"], [role="menuitemcheckbox"], button',
      ),
    ].find((b) => b.textContent?.includes('Keep out of VOD'))!
    expect(vodItem).toBeDefined()

    await act(async () => {
      vodItem.click()
    })
    expect(api.setAudio).toHaveBeenCalledWith('Mic', { tracks: [1, 3, 4, 5, 6] })
  })

  it('rolls back Broadcast level toggle when setAudioLoudness fails and keeps live LUFS pill updating', async () => {
    const setAudioLoudness = vi.fn(async () => {
      throw new Error('loudness failed')
    })
    const { statsStore } = await mountMixer({
      api: { setAudioLoudness },
    })
    await act(async () => {
      statsStore.set({
        engine: {
          loudness: { short_term_lufs: -22.0, true_peak_db: -4.0, target_lufs: null, gain_db: 0 },
        },
      } as unknown as EngineStats)
    })

    const toggleBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Broadcast level',
    )!
    await act(async () => {
      toggleBtn.click()
    })
    await flush()

    expect(toggleBtn.getAttribute('aria-pressed')).toBe('false')
    await act(async () => {
      statsStore.set({
        engine: {
          loudness: { short_term_lufs: -14.0, true_peak_db: -1.5, target_lufs: null, gain_db: 0 },
        },
      } as unknown as EngineStats)
    })
    expect(host.querySelector('[data-loudness-pill]')?.textContent).toBe('On target (-14 LUFS)')
  })

  it('rolls back optimistic track toggle when setAudio fails', async () => {
    const setAudio = vi.fn(async () => {
      throw new Error('audio failed')
    })
    const { desk } = await mountMixer({
      here: [
        makeAudio({ name: 'Mic', tracks: [1, 2, 3, 4, 5, 6] }),
        makeAudio({ name: 'Music', tracks: [1, 3, 4, 5, 6] }),
      ],
      twitchVodTrack: 2,
      api: { setAudio },
    })
    expect(host.querySelectorAll('[data-vod-safe]')).toHaveLength(1)

    const moreMic = host.querySelector<HTMLButtonElement>('button[aria-label="More for Mic"]')!
    await act(async () => {
      moreMic.click()
    })
    const vodItem = [
      ...document.body.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"], [role="menuitemcheckbox"], button',
      ),
    ].find((b) => b.textContent?.includes('Keep out of VOD'))!
    await act(async () => {
      vodItem.click()
    })
    await flush()

    expect(host.querySelectorAll('[data-vod-safe]')).toHaveLength(1)
    expect(desk.audio.reload).toHaveBeenCalled()
  })

  it('uses twitch_vod_track 6 and shows at most one compact VOD indicator in vertical Strip view', async () => {
    localStorage.setItem(
      'fc-studio-mixer',
      JSON.stringify({ vertical: true, locked: [], hidden: [], decay: 'fast', activeOnly: false }),
    )
    const { api } = await mountMixer({
      here: [
        makeAudio({ name: 'Music', tracks: [1, 2, 3, 4, 5] }),
        makeAudio({ name: 'Mic', tracks: [1, 2, 3, 4, 5, 6] }),
      ],
      twitchVodTrack: 6,
    })

    expect(host.querySelectorAll('[data-vod-safe]')).toHaveLength(1)
    const musicBtn = host.querySelector<HTMLButtonElement>('button[aria-label="More for Music"]')!
    expect(musicBtn.textContent).toContain('Music')

    await act(async () => {
      musicBtn.click()
    })
    const vodItem = [
      ...document.body.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"], [role="menuitemcheckbox"], button',
      ),
    ].find((b) => b.textContent?.includes('Keep out of VOD'))!
    await act(async () => {
      vodItem.click()
    })
    expect(api.setAudio).toHaveBeenCalledWith('Music', { tracks: [1, 2, 3, 4, 5, 6] })
  })

  it('offers 1-click Sound preset menu items for Mic and Music sources', async () => {
    const filters = vi.fn(async () => [])
    const addFilter = vi.fn(async () => undefined)
    const removeFilter = vi.fn(async () => undefined)
    const { desk } = await mountMixer({
      here: [
        makeAudio({ name: 'Mic', kind: 'coreaudio_input_capture', mic: true }),
        makeAudio({ name: 'Music', kind: 'coreaudio_output_capture' }),
      ],
      api: { filters, addFilter, removeFilter },
    })

    const moreMic = host.querySelector<HTMLButtonElement>('button[aria-label="More for Mic"]')!
    await act(async () => {
      moreMic.click()
    })
    const presetMic = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (b) => b.textContent?.includes('Sound preset'),
    )!
    expect(presetMic).toBeDefined()
    await act(async () => {
      presetMic.click()
    })
    const cleanBtn = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (b) => b.textContent?.includes('Clean Voice'),
    )!
    await act(async () => {
      cleanBtn.click()
    })
    await flush()
    expect(addFilter).toHaveBeenCalledWith(
      'Mic',
      expect.objectContaining({ kind: 'noise_suppress_filter_v2' }),
    )
    expect(desk.refresh).toHaveBeenCalled()

    addFilter.mockClear()
    const moreMusic = host.querySelector<HTMLButtonElement>('button[aria-label="More for Music"]')!
    await act(async () => {
      moreMusic.click()
    })
    const presetMusic = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (b) => b.textContent?.includes('Sound preset'),
    )!
    await act(async () => {
      presetMusic.click()
    })
    const duckBtn = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (b) => b.textContent?.includes('Duck under Mic'),
    )!
    await act(async () => {
      duckBtn.click()
    })
    await flush()
    expect(addFilter).toHaveBeenCalledWith(
      'Music',
      expect.objectContaining({
        kind: 'compressor_filter',
        settings: expect.objectContaining({ sidechain_source: 'Mic', voice_only: true }),
      }),
    )
  })
})
