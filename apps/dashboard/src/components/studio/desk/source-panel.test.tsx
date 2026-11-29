import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { EngineFilter, EngineStats } from '@ferrocast/api'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../../../lib/store'
import { createDeskStatsStore, DeskProvider, type Desk } from './common'
import * as cleanmicUi from './cleanmic-ui'
import { SourcePanel } from './source-panel'

let root: Root | null = null

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
  currentToasts().forEach((t) => dismissToast(t.id))
})

function deferred<T = void>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function mountFilters(
  initial: EngineFilter[],
  editFilter: (source: string, filter: string, act: string) => Promise<void>,
) {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const filters = vi.fn(async () => initial)
  useLive.setState({ conn: { client: {} } as never })
  const desk = {
    api: {
      filters,
      editFilter,
      levels: async () => ({}),
    },
    audio: {
      data: [
        {
          name: 'Mic',
          kind: 'coreaudio_input_capture',
          channel: 1,
          volume_db: 0,
          muted: false,
          monitor: 'off',
        },
      ],
      set: vi.fn(),
      reload: vi.fn(),
    },
    items: { data: [], set: vi.fn(), reload: vi.fn() },
    kinds: {
      data: {
        inputs: [{ id: 'coreaudio_input_capture', name: 'Microphone' }],
        filters: [
          { id: 'expander_filter', name: 'Expander' },
          { id: 'upward_compressor_filter', name: 'Upward Compressor' },
        ],
        transitions: [],
        encoders: [],
        outputs: [],
      },
    },
    scene: 'Main',
    canvas: 'main',
    editing: 'Mic',
    edit: vi.fn(),
    editTab: 'filters',
    refresh: vi.fn(),
    undone: 0,
  } as unknown as Desk

  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () =>
    root!.render(
      <DeskProvider value={desk}>
        <SourcePanel />
      </DeskProvider>,
    ),
  )
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20))
  })
  return { host, filters, edit: desk.edit as ReturnType<typeof vi.fn> }
}

describe('the source drawer', () => {
  it('stays open when the page outside it is pressed; only Close and Escape close it', async () => {
    const { host, edit } = await mountFilters(
      [{ name: 'Quieten the room', kind: 'expander_filter', enabled: true }],
      vi.fn(async () => undefined),
    )
    const outside = document.body.appendChild(document.createElement('div'))
    await act(async () => {
      outside.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(edit).not.toHaveBeenCalled()
    await act(async () =>
      (host.querySelector('button[aria-label="Close"]') as HTMLButtonElement).click(),
    )
    expect(edit).toHaveBeenCalledWith(null)
    edit.mockClear()
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(edit).toHaveBeenCalledWith(null)
  })

  it('says nothing under Filters on it when there are none, and keeps Add a filter', async () => {
    const { host } = await mountFilters(
      [],
      vi.fn(async () => undefined),
    )
    expect(host.textContent).not.toContain('None yet.')
    expect(host.textContent).toContain('Filters on it')
    expect(
      [...host.querySelectorAll('button')].some((b) => b.textContent?.includes('Add a filter')),
    ).toBe(true)
  })
})

describe('instant filter toggle (no reload)', () => {
  it('flips the filter switch immediately before the request resolves and never reloads the list', async () => {
    const req = deferred<void>()
    const editFilter = vi.fn(() => req.promise)
    const { host, filters } = await mountFilters(
      [{ name: 'Quieten the room', kind: 'expander_filter', enabled: true }],
      editFilter,
    )
    expect(filters).toHaveBeenCalledTimes(1)

    const sw = host.querySelector(
      'button[role="switch"][aria-label="Quieten the room on"]',
    ) as HTMLButtonElement
    expect(sw).not.toBeNull()
    expect(sw.getAttribute('aria-checked')).toBe('true')

    // Click while editFilter is still pending: UI flips synchronously!
    await act(async () => sw.click())
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(editFilter).toHaveBeenCalledWith('Mic', 'Quieten the room', 'disable')

    // Resolving must NOT trigger a GET /filters reload.
    await act(async () => {
      req.resolve()
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(filters).toHaveBeenCalledTimes(1)
  })

  it('reverts and shows a toast if editFilter rejects, without reverting a newer click', async () => {
    const first = deferred<void>()
    const second = deferred<void>()
    let call = 0
    const editFilter = vi.fn(() => (++call === 1 ? first.promise : second.promise))
    const { host } = await mountFilters(
      [{ name: 'Lift quiet sounds', kind: 'upward_compressor_filter', enabled: true }],
      editFilter,
    )
    const sw = host.querySelector(
      'button[role="switch"][aria-label="Lift quiet sounds on"]',
    ) as HTMLButtonElement

    // Toggle off (req 1), then immediately back on (req 2).
    await act(async () => sw.click())
    expect(sw.getAttribute('aria-checked')).toBe('false')
    await act(async () => sw.click())
    expect(sw.getAttribute('aria-checked')).toBe('true')

    // If req 1 rejects late, req 2's state ('true') stays intact.
    await act(async () => {
      first.reject(new Error('stale error'))
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(sw.getAttribute('aria-checked')).toBe('true')

    // If the latest request rejects, it reverts to 'false' and shows an error toast.
    await act(async () => {
      second.reject(new Error('Engine busy'))
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(currentToasts().some((t) => t.tone === 'error')).toBe(true)
  })

  it('does not corrupt another source when a slow toggle fails after switching sources', async () => {
    const req = deferred<void>()
    const editFilter = vi.fn(() => req.promise)
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const filters = vi.fn(async (src: string) =>
      src === 'Mic'
        ? [{ name: 'Shared', kind: 'expander_filter', enabled: true }]
        : [{ name: 'Shared', kind: 'expander_filter', enabled: true }],
    )
    useLive.setState({ conn: { client: {} } as never })
    const makeDesk = (editing: string) =>
      ({
        api: { filters, editFilter, levels: async () => ({}) },
        audio: {
          data: [
            {
              name: 'Mic',
              kind: 'coreaudio_input_capture',
              channel: 1,
              volume_db: 0,
              muted: false,
              monitor: 'off',
            },
            {
              name: 'Desk',
              kind: 'coreaudio_output_capture',
              channel: 2,
              volume_db: 0,
              muted: false,
              monitor: 'off',
            },
          ],
          set: vi.fn(),
          reload: vi.fn(),
        },
        items: { data: [], set: vi.fn(), reload: vi.fn() },
        kinds: {
          data: {
            inputs: [],
            filters: [{ id: 'expander_filter', name: 'Expander' }],
            transitions: [],
            encoders: [],
            outputs: [],
          },
        },
        scene: 'Main',
        canvas: 'main',
        editing,
        edit: vi.fn(),
        editTab: 'filters',
        refresh: vi.fn(),
        undone: 0,
      }) as unknown as Desk

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <DeskProvider value={makeDesk('Mic')}>
          <SourcePanel />
        </DeskProvider>,
      ),
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    const micSwitch = host.querySelector(
      'button[role="switch"][aria-label="Shared on"]',
    ) as HTMLButtonElement
    await act(async () => micSwitch.click())
    expect(micSwitch.getAttribute('aria-checked')).toBe('false')

    // Switch drawer to Desk before Mic's toggle fails.
    await act(async () =>
      root!.render(
        <DeskProvider value={makeDesk('Desk')}>
          <SourcePanel />
        </DeskProvider>,
      ),
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    const deskSwitch = host.querySelector(
      'button[role="switch"][aria-label="Shared on"]',
    ) as HTMLButtonElement
    expect(deskSwitch.getAttribute('aria-checked')).toBe('true')

    // Mic's late failure must NOT flip Desk's identically named filter off.
    await act(async () => {
      req.reject(new Error('Mic offline'))
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(deskSwitch.getAttribute('aria-checked')).toBe('true')
  })
})

describe('PositionTab grouped child frame sync', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('updates cached frame inside group children when setTransform resolves', async () => {
    vi.useFakeTimers()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    useLive.setState({ conn: { client: {} } as never })

    let cachedItems = [
      {
        id: 10,
        name: 'Cam Group',
        kind: 'group',
        visible: true,
        locked: false,
        audio: false,
        group: true,
        frame: [400, 0, 0, 300, 100, 100],
        children: [
          {
            id: 20,
            name: 'Cam',
            kind: 'av_capture_input_v2',
            visible: true,
            locked: false,
            audio: false,
            group: false,
            frame: [400, 0, 0, 300, 100, 100],
            children: [],
          },
        ],
      },
    ]

    const setTransform = vi.fn(async () => ({
      ...cachedItems[0]!.children[0]!,
      frame: [400, 0, 0, 300, 250, 100],
    }))

    const itemsResource = {
      get data() {
        return cachedItems
      },
      set: vi.fn((updater: (prev: typeof cachedItems | undefined) => typeof cachedItems) => {
        cachedItems = updater(cachedItems)
      }),
      reload: vi.fn(),
    }

    const desk = {
      api: {
        filters: vi.fn(async () => []),
        transform: vi.fn(async () => ({
          x: 100,
          y: 100,
          rotation: 0,
          scale_x: 1,
          scale_y: 1,
          alignment: 5,
          bounds: 'stretch',
          bounds_alignment: 5,
          bounds_width: 400,
          bounds_height: 300,
          crop_left: 0,
          crop_top: 0,
          crop_right: 0,
          crop_bottom: 0,
          width: 1920,
          height: 1080,
        })),
        setTransform,
        levels: vi.fn(async () => ({})),
      },
      audio: { data: [], set: vi.fn(), reload: vi.fn() },
      items: itemsResource,
      kinds: {
        data: {
          inputs: [{ id: 'av_capture_input_v2', name: 'Camera' }],
          filters: [],
          transitions: [],
          encoders: [],
          outputs: [],
        },
      },
      scene: 'Main',
      canvas: 'main',
      editing: 'Cam',
      edit: vi.fn(),
      editTab: 'position',
      selected: 20,
      size: { width: 1920, height: 1080 },
      refresh: vi.fn(),
      undone: 0,
    } as unknown as Desk

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <DeskProvider value={desk}>
          <SourcePanel />
        </DeskProvider>,
      )
      await Promise.resolve()
      await Promise.resolve()
    })

    const xInput = host.querySelector('input[aria-label="X"]') as HTMLInputElement
    expect(xInput).not.toBeNull()
    const setNativeValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!
    await act(async () => {
      setNativeValue.call(xInput, '250')
      xInput.dispatchEvent(new Event('input', { bubbles: true }))
      xInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(setTransform).toHaveBeenCalledTimes(1)
    expect(itemsResource.set).toHaveBeenCalledTimes(1)
    expect(cachedItems[0]!.children[0]!.frame).toEqual([400, 0, 0, 300, 250, 100])
  })
})

describe('CleanMic stats selector subscription', () => {
  it('does not re-render CleanMic on 1 Hz stats ticks when stream.active stays unchanged', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const cleanMicSpy = vi.spyOn(cleanmicUi, 'CleanMicControl')
    useLive.setState({ conn: { client: {} } as never })
    const statsStore = createDeskStatsStore()
    statsStore.set({
      stream: { active: false, reconnecting: false, bytes: 0, frames: 0, dropped: 0, error: null },
      engine: { cpu: 5, fps: 60 },
    } as unknown as EngineStats)

    const desk = {
      api: {
        filters: vi.fn(async () => []),
        levels: vi.fn(async () => ({})),
        sources: vi.fn(async () => []),
        audioByName: vi.fn(async () => null),
        filterSettings: vi.fn(async () => ({})),
      },
      audio: {
        data: [
          {
            name: 'Mic',
            kind: 'coreaudio_input_capture',
            channel: 3,
            volume_db: 0,
            muted: false,
            monitor: 'off',
            balance: 0.5,
            sync_ms: 0,
            mono: false,
            tracks: [1],
            active: true,
          },
        ],
        set: vi.fn(),
        reload: vi.fn(),
      },
      items: { data: [], set: vi.fn(), reload: vi.fn() },
      scenes: { data: { current: 'Main', scenes: [] }, set: vi.fn(), reload: vi.fn() },
      pictureScenes: [{ name: 'Main' }],
      kinds: {
        data: {
          inputs: [{ id: 'coreaudio_input_capture', name: 'Microphone' }],
          filters: [],
          transitions: [],
          encoders: [],
          outputs: [],
        },
      },
      scene: 'Main',
      canvas: 'main',
      editing: 'Mic',
      edit: vi.fn(),
      editTab: 'sound',
      refresh: vi.fn(),
      undone: 0,
    } as unknown as Desk

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <DeskProvider value={desk} statsStore={statsStore}>
          <SourcePanel />
        </DeskProvider>,
      )
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    const baseline = cleanMicSpy.mock.calls.length

    await act(async () => {
      statsStore.set({
        stream: {
          active: false,
          reconnecting: false,
          bytes: 500,
          frames: 30,
          dropped: 0,
          error: null,
        },
        engine: { cpu: 22, fps: 60 },
      } as unknown as EngineStats)
    })
    await act(async () => {
      statsStore.set({
        stream: {
          active: false,
          reconnecting: false,
          bytes: 1000,
          frames: 60,
          dropped: 0,
          error: null,
        },
        engine: { cpu: 30, fps: 60 },
      } as unknown as EngineStats)
    })
    expect(cleanMicSpy.mock.calls.length).toBe(baseline)
    cleanMicSpy.mockRestore()
  })

  it('drops buffered unmount edits when collectionKeyRef advances on collection switch and separates Plays in pills with gap-1', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    useLive.setState({ conn: { client: {} } as never })
    const update = vi.fn(async () => ({}))
    const collectionKeyRef = { current: 1 }
    const desk = {
      api: {
        sourceOptions: vi.fn(async () => [
          {
            key: 'text',
            label: 'Text',
            kind: 'text',
            help: '',
            visible: true,
            enabled: true,
            min: null,
            max: null,
            step: null,
            slider: false,
            suffix: '',
            choices: [],
            values: [],
            group: [],
            text_type: '',
          },
        ]),
        settings: vi.fn(async () => ({ text: 'Old Collection Text' })),
        update,
        filters: vi.fn(async () => []),
        levels: vi.fn(async () => ({})),
        sources: vi.fn(async () => [{ name: 'Banner', kind: 'ferrocast_text', scenes: ['Main'] }]),
      },
      scenes: { data: { scenes: [{ name: 'Main' }, { name: 'Outro' }] } },
      allScenes: [{ name: 'Main' }, { name: 'Outro' }],
      pictureScenes: [{ name: 'Main' }, { name: 'Outro' }],
      pictureCurrent: 'Main',
      scene: 'Main',
      canvas: 'main',
      audio: {
        data: [
          {
            name: 'Banner',
            kind: 'ferrocast_text',
            channel: null,
            volume_db: 0,
            muted: false,
            monitor: 'off',
          },
        ],
        set: vi.fn(),
        reload: vi.fn(),
      },
      items: {
        data: [
          {
            id: 5,
            name: 'Banner',
            kind: 'ferrocast_text',
            visible: true,
            locked: false,
            audio: true,
            group: false,
            blend: 'normal',
            scale_filter: 'off',
            children: [],
          },
        ],
        set: vi.fn(),
        reload: vi.fn(),
      },
      kinds: {
        data: {
          inputs: [
            {
              id: 'ferrocast_text',
              name: 'Text',
              fields: [{ key: 'text', kind: 'text', label: 'Text' }],
            },
          ],
          filters: [],
          transitions: [],
          encoders: [],
          outputs: [],
        },
      },
      editing: 'Banner',
      edit: vi.fn(),
      editTab: 'sound',
      selected: 5,
      size: { width: 1920, height: 1080 },
      refresh: vi.fn(),
      undone: 0,
      collectionKey: 1,
      collectionKeyRef,
    } as unknown as Desk

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <DeskProvider value={desk}>
          <SourcePanel />
        </DeskProvider>,
      )
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    const rg = host.querySelector('[role="radiogroup"][aria-labelledby="plays-in"]')
    expect(rg?.className).toMatch(/\bgap-1\b/)

    // Switch to Settings tab, type pending change, then bump collectionKeyRef before unmount.
    const settingsTab = host.querySelector('#tab-settings') as HTMLButtonElement | null
    expect(settingsTab).not.toBeNull()
    await act(async () => settingsTab!.click())
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    const input = host.querySelector('input[type="text"], textarea') as HTMLInputElement | null
    expect(input).not.toBeNull()
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!
      set.call(input, 'Unsaved Old Collection Edit')
      input!.dispatchEvent(new Event('input', { bubbles: true }))
    })

    // Simulate closing SourcePanel specifically due to a collection change.
    collectionKeyRef.current = 2
    await act(async () => {
      root!.unmount()
    })
    root = null
    expect(update).not.toHaveBeenCalled()
  })
})

describe('the source drawer for a sound that is not in this scene', () => {
  // The sound's "Plays in" was moved to other scenes: it left this one's lists, but it is the
  // same sound, and the drawer keeps showing all of it.
  async function mountAway(use: { name: string; kind: string; scenes: string[] }[]) {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    useLive.setState({ conn: { client: {} } as never })
    const mic = {
      name: 'Maonocaster G1 Neo 2',
      kind: 'coreaudio_input_capture',
      channel: null,
      volume_db: -3,
      muted: false,
      monitor: 'off',
    }
    const api = {
      filters: vi.fn(async () => []),
      levels: async () => ({}),
      sources: vi.fn(async () => use),
      audio: vi.fn(async (scene: string) => (scene === 'Starting' ? [mic] : [])),
      settings: vi.fn(async () => ({})),
      sourceOptions: vi.fn(async () => []),
    }
    const desk = {
      api,
      audio: {
        data: [{ ...mic, name: 'Desktop Audio', channel: 1 }],
        set: vi.fn(),
        reload: vi.fn(),
      },
      items: { data: [], set: vi.fn(), reload: vi.fn() },
      kinds: {
        data: {
          inputs: [{ id: 'coreaudio_input_capture', name: 'Microphone' }],
          filters: [],
          transitions: [],
          encoders: [],
          outputs: [],
        },
      },
      scenes: { data: { current: 'Gameplay', scenes: [{ name: 'Gameplay' }] } },
      scene: 'Gameplay',
      canvas: 'main',
      pictureScenes: [{ name: 'Gameplay' }, { name: 'Starting' }, { name: 'Main' }],
      pictureCurrent: 'Gameplay',
      editing: 'Maonocaster G1 Neo 2',
      edit: vi.fn(),
      editTab: null,
      refresh: vi.fn(),
      undone: 0,
    } as unknown as Desk
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <DeskProvider value={desk}>
          <SourcePanel />
        </DeskProvider>,
      ),
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    return { host, api, edit: desk.edit as ReturnType<typeof vi.fn> }
  }

  it('keeps showing the same sound, with its tabs, its type and where it plays', async () => {
    const { host, api, edit } = await mountAway([
      {
        name: 'Maonocaster G1 Neo 2',
        kind: 'coreaudio_input_capture',
        scenes: ['Starting', 'Main'],
      },
    ])
    expect(api.sources).toHaveBeenCalled()
    expect(api.audio).toHaveBeenCalledWith('Starting', 'main')
    expect(edit).not.toHaveBeenCalled()
    const tabs = [...host.querySelectorAll('[role="tab"]')].map((t) => t.textContent)
    expect(tabs).toEqual(expect.arrayContaining(['Filters', 'Settings', 'Sound']))
    expect(host.querySelector('aside')!.textContent).toContain('Microphone')
    const note = host.querySelector('[data-not-in-scene]')!
    expect(note.textContent).toBe('Not in this scene · plays in Starting, Main')
    // It opens on Sound, as a sound does, with its meter and Plays in.
    expect(host.querySelector('section[aria-label="Sound"]')).not.toBeNull()
    expect(host.querySelector('section[aria-label="Plays in"]')).not.toBeNull()
  })

  it('closes when the sound is gone from the collection', async () => {
    const { edit, host } = await mountAway([])
    expect(edit).toHaveBeenCalledWith(null)
    expect(host.querySelector('[data-not-in-scene]')).toBeNull()
  })

  it('does not say a sound is not in the scene it is in (a stale list)', async () => {
    const { host } = await mountAway([
      {
        name: 'Maonocaster G1 Neo 2',
        kind: 'coreaudio_input_capture',
        scenes: ['Gameplay', 'Main'],
      },
    ])
    expect(host.querySelector('[data-not-in-scene]')).toBeNull()
  })

  it('does not close for a scene’s own filters (a scene is not in the sources’ list)', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    useLive.setState({ conn: { client: {} } as never })
    const api = {
      filters: vi.fn(async () => []),
      levels: async () => ({}),
      sources: vi.fn(async () => []),
      audio: vi.fn(async () => []),
      settings: vi.fn(async () => ({})),
      sourceOptions: vi.fn(async () => []),
    }
    const desk = {
      api,
      audio: { data: [], set: vi.fn(), reload: vi.fn() },
      items: { data: [], set: vi.fn(), reload: vi.fn() },
      kinds: { data: { inputs: [], filters: [], transitions: [], encoders: [], outputs: [] } },
      scene: 'Gameplay',
      canvas: 'main',
      allScenes: [{ name: 'Gameplay' }, { name: 'BRB' }],
      pictureScenes: [{ name: 'Gameplay' }, { name: 'BRB' }],
      pictureCurrent: 'Gameplay',
      editing: 'BRB',
      edit: vi.fn(),
      editTab: 'filters',
      refresh: vi.fn(),
      undone: 0,
    } as unknown as Desk
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <DeskProvider value={desk}>
          <SourcePanel />
        </DeskProvider>,
      ),
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    expect(desk.edit).not.toHaveBeenCalled()
    expect(api.sources).not.toHaveBeenCalled()
    expect(host.querySelector('aside')).not.toBeNull()
  })

  it('says nothing about another scene for a sound that is in this one', async () => {
    const { host } = await mountFilters(
      [],
      vi.fn(async () => undefined),
    )
    expect(host.querySelector('[data-not-in-scene]')).toBeNull()
  })
})

describe('Plays in for a global sound: one picture at a time (3.8.3)', () => {
  async function mountGlobal(
    flags: { main: boolean; vertical: boolean },
    opts?: { here?: boolean; vertical?: boolean },
  ) {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    useLive.setState({ conn: { client: {} } as never })
    const mic = {
      name: 'Mic',
      kind: 'coreaudio_input_capture',
      channel: 3,
      volume_db: -3,
      muted: false,
      monitor: 'off',
      global_main: flags.main,
      global_vertical: flags.vertical,
    }
    const api = {
      filters: vi.fn(async () => []),
      levels: async () => ({}),
      sources: vi.fn(async () => []),
      // The lists: a picture the sound is not Everywhere on has it only where a scene shows it.
      audio: vi.fn(async (_scene: string, canvas?: string) =>
        (canvas === 'vertical' ? flags.vertical : flags.main) ? [mic] : [],
      ),
      settings: vi.fn(async () => ({})),
      sourceOptions: vi.fn(async () => []),
      setAudio: vi.fn(async () => undefined),
      setChannel: vi.fn(async () => undefined),
      addExisting: vi.fn(async () => undefined),
      items: vi.fn(async () => []),
      editItem: vi.fn(async () => undefined),
    }
    const desk = {
      api,
      audio: { data: opts?.here === false ? [] : [mic], set: vi.fn(), reload: vi.fn() },
      items: { data: [], set: vi.fn(), reload: vi.fn() },
      kinds: { data: { inputs: [], filters: [], transitions: [], encoders: [], outputs: [] } },
      scenes: {
        data: {
          current: 'Main',
          scenes: [{ name: 'Main' }, { name: 'BRB' }],
          vertical: { scenes: [{ name: 'Tall' }, { name: 'Tall 2' }] },
        },
      },
      scene: opts?.vertical ? 'Tall' : 'Main',
      canvas: opts?.vertical ? 'vertical' : 'main',
      allScenes: [{ name: 'Main' }, { name: 'BRB' }, { name: 'Tall' }, { name: 'Tall 2' }],
      pictureScenes: opts?.vertical
        ? [{ name: 'Tall' }, { name: 'Tall 2' }]
        : [{ name: 'Main' }, { name: 'BRB' }],
      pictureCurrent: opts?.vertical ? 'Tall' : 'Main',
      editing: 'Mic',
      edit: vi.fn(),
      editTab: 'sound',
      refresh: vi.fn(),
      undone: 0,
    } as unknown as Desk
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <DeskProvider value={desk}>
          <SourcePanel />
        </DeskProvider>,
      ),
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    return { host, api, desk }
  }
  const radio = (host: HTMLElement, side: string, label: string) =>
    [...host.querySelectorAll(`[data-plays-in="${side}"] [role="radio"]`)].find(
      (r) => r.textContent === label,
    ) as HTMLButtonElement

  it('says where it plays on each picture, and cannot be taken off the last one', async () => {
    const { host } = await mountGlobal({ main: true, vertical: false })
    expect(radio(host, 'main', 'Every scene').getAttribute('aria-checked')).toBe('true')
    expect(radio(host, 'vertical', 'Not on vertical').getAttribute('aria-checked')).toBe('true')
    expect(radio(host, 'vertical', 'Every scene').getAttribute('aria-checked')).toBe('false')
    // Main is its only picture: Not on main would delete it, so it is not offered as a click.
    expect(radio(host, 'main', 'Not on main').disabled).toBe(true)
    expect(host.querySelector('aside')!.textContent).toContain('Every main scene')
  })

  it('switches a picture on, and takes one off that picture only', async () => {
    const { host, api } = await mountGlobal({ main: true, vertical: true })
    await act(async () => radio(host, 'vertical', 'Not on vertical').click())
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(api.setChannel).toHaveBeenCalledWith(3, null, { from: 'vertical' })
    expect(api.setAudio).not.toHaveBeenCalled()
  })

  it('switches the vertical picture on with its own flag, not the main one', async () => {
    const { host, api } = await mountGlobal({ main: true, vertical: false })
    await act(async () => radio(host, 'vertical', 'Every scene').click())
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(api.setAudio).toHaveBeenCalledWith('Mic', { global_vertical: true })
  })

  it('plays it only in the scenes picked on one picture, adding them before it leaves Every scene', async () => {
    const { host, api } = await mountGlobal({ main: true, vertical: true })
    await act(async () => radio(host, 'vertical', 'Some scenes').click())
    const tile = [...host.querySelectorAll('[data-plays-in="vertical"] button[aria-pressed]')].find(
      (b) => b.textContent === 'Tall 2',
    ) as HTMLButtonElement
    await act(async () => tile.click())
    const go = [...host.querySelectorAll('[data-plays-in="vertical"] button')].find((b) =>
      b.textContent?.startsWith('Play only in'),
    ) as HTMLButtonElement
    expect(go.textContent).toBe('Play only in Tall 2')
    await act(async () => go.click())
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
    expect(api.addExisting).toHaveBeenCalledWith('Tall 2', 'Mic')
    expect(api.setAudio).toHaveBeenCalledWith('Mic', { global_vertical: false })
    // Items first, then the switch: never silent in between.
    expect(api.addExisting.mock.invocationCallOrder[0]).toBeLessThan(
      api.setAudio.mock.invocationCallOrder[0]!,
    )
  })

  it('keeps showing a sound taken off the picture being edited, found on the other picture', async () => {
    // Taken off the vertical picture while it is the one edited: not in its list any more.
    const { desk, host, api } = await mountGlobal(
      { main: true, vertical: false },
      { here: false, vertical: true },
    )
    // The vertical picture's lists do not have it: the main ones are asked, and it is found there.
    expect(api.audio).toHaveBeenCalledWith('Main', 'main')
    expect(desk.edit).not.toHaveBeenCalled()
    expect(host.querySelector('section[aria-label="Plays in"]')).not.toBeNull()
  })

  it('is read-only for an app from before 3.8.3, which has one switch for both pictures', async () => {
    const { host } = await mountGlobal(
      { main: undefined as never, vertical: undefined as never },
      { here: true },
    )
    expect(host.querySelectorAll('[data-plays-in]').length).toBe(0)
    expect(host.querySelector('section[aria-label="Plays in"]')!.textContent).toContain(
      'Every scene, on both pictures.',
    )
  })
})
