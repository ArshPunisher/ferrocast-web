import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ApiError, type EngineAudio, type EngineSourceUse } from '@ferrocast/api'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../../../lib/store'
import { AddSourceDialog } from './add-source'
import { DeskProvider, type Desk } from './common'
import { forgetForms } from './kind-cache'

let root: Root | null = null

function deferred<T = void>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks() {
  await act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve()
  })
}

const MIC_OPTIONS = [
  {
    key: 'device_id',
    label: 'Device',
    kind: 'list',
    visible: true,
    choices: ['MacBook Pro Microphone', 'Shure MV7 USB'],
    values: ['mic-builtin', 'mic-shure'],
  },
]

function makeDesk({
  canvas = 'vertical',
  scene = 'Vertical',
  sources = [{ name: 'Mic', kind: 'coreaudio_input_capture', scenes: [] }],
  settingsByName = { Mic: { device_id: 'mic-builtin' } },
  wideAudio = [
    {
      name: 'Mic',
      kind: 'coreaudio_input_capture',
      channel: 3,
      volume_db: 0,
      muted: false,
      monitor: 'off',
      global_main: true,
      global_vertical: false,
    },
  ],
  tallAudio = [],
  apiOverrides = {},
  adding = 'mic',
  inputs = [{ id: 'coreaudio_input_capture', name: 'Audio Input Capture' }],
}: {
  canvas?: 'main' | 'vertical'
  scene?: string
  sources?: EngineSourceUse[]
  settingsByName?: Record<string, Record<string, unknown>>
  wideAudio?: EngineAudio[]
  tallAudio?: EngineAudio[]
  apiOverrides?: Record<string, unknown>
  adding?: string
  inputs?: { id: string; name: string }[]
} = {}) {
  const refresh = vi.fn()
  const select = vi.fn()
  const setAdding = vi.fn()
  const api = {
    sources: vi.fn(async () => sources),
    settings: vi.fn(async (name: string) => settingsByName[name] ?? {}),
    options: vi.fn(async () => MIC_OPTIONS),
    defaults: vi.fn(async () => ({ device_id: 'mic-builtin' })),
    audio: vi.fn(async (_scene: string, side?: 'main' | 'vertical') =>
      side === 'vertical' ? tallAudio : wideAudio,
    ),
    setAudio: vi.fn(async () => undefined),
    addExisting: vi.fn(async () => ({ item: { id: 99, name: 'Main mic' } })),
    addSource: vi.fn(async (_sc: string, s: { name: string }) => ({
      item: { id: 42, name: s.name },
    })),
    setChannel: vi.fn(async () => undefined),
    screenAccess: vi.fn(async () => ({ granted: true })),
    ...apiOverrides,
  }
  const scenesData = {
    current: 'Main',
    scenes: [{ name: 'Main', items: 1, current: true, preview: false, transition: null }],
    vertical: {
      current: 'Vertical',
      scenes: [{ name: 'Vertical', items: 0, current: true, preview: false, transition: null }],
    },
  }
  const desk = {
    api: api as unknown as Desk['api'],
    scenes: { data: scenesData, error: null, loading: false, reload: vi.fn(), set: vi.fn() },
    scene,
    canvas,
    allScenes: [...scenesData.scenes, ...scenesData.vertical.scenes],
    pictureScenes: canvas === 'vertical' ? scenesData.vertical.scenes : scenesData.scenes,
    pictureCurrent: scene,
    items: { data: [], error: null, loading: false, reload: vi.fn(), set: vi.fn() },
    audio: {
      data: canvas === 'vertical' ? tallAudio : wideAudio,
      error: null,
      loading: false,
      reload: vi.fn(),
      set: vi.fn(),
    },
    kinds: {
      data: {
        inputs,
        filters: [],
        transitions: [],
        encoders: [],
        outputs: [],
      },
      error: null,
      loading: false,
      reload: vi.fn(),
      set: vi.fn(),
    },
    prefs: { data: null, error: null, loading: false, reload: vi.fn(), set: vi.fn() },
    refresh,
    select,
    adding,
    setAdding,
  } as unknown as Desk
  return { desk, api, refresh, select, setAdding }
}

function btn(textOrPattern: string | RegExp): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    typeof textOrPattern === 'string'
      ? b.textContent?.trim() === textOrPattern || b.getAttribute('aria-label') === textOrPattern
      : textOrPattern.test(b.textContent ?? ''),
  )
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open')
  }
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia
})

afterEach(async () => {
  if (root) {
    const r = root
    root = null
    await act(async () => r.unmount())
  }
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
  currentToasts().forEach((t) => dismissToast(t.id))
  forgetForms()
})

async function mountAdd(desk: Desk) {
  useLive.setState({ conn: { client: { request: vi.fn(async () => ({ image: null })) } } as never })
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => {
    root!.render(
      <DeskProvider value={desk}>
        <AddSourceDialog />
      </DeskProvider>,
    )
  })
  await flushMicrotasks()
}

describe('AddSourceDialog when a mic or sound device already is a source', () => {
  it('leaves the flow unchanged when a new mic device is picked', async () => {
    const { desk } = makeDesk()
    await mountAdd(desk)

    await act(async () => btn(/Shure MV7 USB/)!.click())
    await flushMicrotasks()

    expect(document.querySelector('[data-testid="sound-reuse-option"]')).toBeNull()
    expect(document.querySelector('[data-testid="sound-copy-option"]')).toBeNull()
    const nameLabel = [...document.querySelectorAll('label')].find(
      (l) => l.textContent?.trim() === 'Name',
    )!
    const nameInput = document.getElementById(nameLabel.getAttribute('for')!) as HTMLInputElement
    expect(nameInput.value).toBe('Shure MV7 USB')
  })

  it('first offers Use <name> ("same filters") then Add a separate copy, shares via setAudio with global_vertical, and handles working/done states', async () => {
    const pending = deferred<void>()
    const setAudio = vi.fn(() => pending.promise)
    const { desk, api, refresh, setAdding } = makeDesk({
      sources: [{ name: 'MacBook Pro Microphone', kind: 'coreaudio_input_capture', scenes: [] }],
      settingsByName: { 'MacBook Pro Microphone': { device_id: 'mic-builtin' } },
      wideAudio: [
        {
          name: 'MacBook Pro Microphone',
          kind: 'coreaudio_input_capture',
          channel: 3,
          volume_db: 0,
          muted: false,
          monitor: 'off',
          global_main: true,
          global_vertical: false,
        },
      ],
      apiOverrides: { setAudio },
    })
    await mountAdd(desk)

    await act(async () => btn(/MacBook Pro Microphone/)!.click())
    await flushMicrotasks()

    const reuseBox = document.querySelector('[data-testid="sound-reuse-option"]')!
    const copyBox = document.querySelector('[data-testid="sound-copy-option"]')!
    expect(reuseBox).toBeTruthy()
    expect(copyBox).toBeTruthy()
    expect(
      reuseBox.compareDocumentPosition(copyBox) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(reuseBox.textContent).toContain('same filters')
    expect(copyBox.textContent).toContain('Add a separate copy')

    // Start sharing -> working state.
    const useBtn = btn('Use MacBook Pro Microphone')!
    await act(async () => useBtn.click())
    expect(useBtn.disabled).toBe(true)
    expect(useBtn.getAttribute('aria-busy')).toBe('true')
    expect(setAudio).toHaveBeenCalledWith('MacBook Pro Microphone', { global_vertical: true })
    expect(api.addSource).not.toHaveBeenCalled()
    expect(setAdding).not.toHaveBeenCalled()

    // Finish -> done state: refreshes and closes without creating "<name> 2".
    await act(async () => pending.resolve())
    await flushMicrotasks()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(setAdding).toHaveBeenCalledWith(null)
    expect(api.addSource).not.toHaveBeenCalled()
    expect(api.setChannel).not.toHaveBeenCalled()
  })

  it('sets global_main true when sharing an existing vertical global mic onto the main picture', async () => {
    const { desk, api, setAdding } = makeDesk({
      canvas: 'main',
      scene: 'Main',
      sources: [{ name: 'Tall mic', kind: 'coreaudio_input_capture', scenes: [] }],
      settingsByName: { 'Tall mic': { device_id: 'mic-builtin' } },
      wideAudio: [],
      tallAudio: [
        {
          name: 'Tall mic',
          kind: 'coreaudio_input_capture',
          channel: 4,
          volume_db: 0,
          muted: false,
          monitor: 'off',
          global_main: false,
          global_vertical: true,
        },
      ],
    })
    await mountAdd(desk)

    await act(async () => btn(/MacBook Pro Microphone/)!.click())
    await flushMicrotasks()

    await act(async () => btn('Use Tall mic')!.click())
    await flushMicrotasks()

    expect(api.setAudio).toHaveBeenCalledWith('Tall mic', { global_main: true })
    expect(setAdding).toHaveBeenCalledWith(null)
  })

  it('uses addExisting for a per-scene sound without a global channel', async () => {
    const { desk, api, setAdding } = makeDesk({
      sources: [{ name: 'Main mic', kind: 'coreaudio_input_capture', scenes: ['Main'] }],
      settingsByName: { 'Main mic': { device_id: 'mic-builtin' } },
      wideAudio: [
        {
          name: 'Main mic',
          kind: 'coreaudio_input_capture',
          channel: null,
          volume_db: 0,
          muted: false,
          monitor: 'off',
          global_main: false,
          global_vertical: false,
        },
      ],
    })
    await mountAdd(desk)

    await act(async () => btn(/MacBook Pro Microphone/)!.click())
    await flushMicrotasks()

    await act(async () => btn('Use Main mic')!.click())
    await flushMicrotasks()

    expect(api.addExisting).toHaveBeenCalledWith('Vertical', 'Main mic')
    expect(api.setAudio).not.toHaveBeenCalled()
    expect(api.addSource).not.toHaveBeenCalled()
    expect(setAdding).toHaveBeenCalledWith(null)
  })

  it('shows the engine error inside the dialog without closing or hiding behind a toast', async () => {
    const setAudio = vi.fn(async () => {
      throw new ApiError(422, 'studio_failed', 'Mic channel is locked.', 'Close Settings first.')
    })
    const { desk, setAdding } = makeDesk({ apiOverrides: { setAudio } })
    await mountAdd(desk)

    await act(async () => btn(/MacBook Pro Microphone/)!.click())
    await flushMicrotasks()
    await act(async () => btn('Use Mic')!.click())
    await flushMicrotasks()

    const alert = document.querySelector('[data-testid="add-source-error"][role="alert"]')
    expect(alert).not.toBeNull()
    expect(alert!.textContent).toContain('Mic channel is locked.')
    expect(alert!.textContent).toContain('Close Settings first.')
    expect(setAdding).not.toHaveBeenCalled()
    expect(currentToasts().filter((t) => t.tone === 'error')).toHaveLength(0)
  })

  it('still supports Add a separate copy when explicitly chosen', async () => {
    const { desk, api, setAdding } = makeDesk({
      sources: [{ name: 'MacBook Pro Microphone', kind: 'coreaudio_input_capture', scenes: [] }],
      settingsByName: { 'MacBook Pro Microphone': { device_id: 'mic-builtin' } },
      wideAudio: [
        {
          name: 'MacBook Pro Microphone',
          kind: 'coreaudio_input_capture',
          channel: 3,
          volume_db: 0,
          muted: false,
          monitor: 'off',
          global_main: true,
          global_vertical: false,
        },
      ],
    })
    await mountAdd(desk)

    await act(async () => btn(/MacBook Pro Microphone/)!.click())
    await flushMicrotasks()

    await act(async () => btn('Add')!.click())
    await flushMicrotasks()

    expect(api.addSource).toHaveBeenCalledWith(
      'Vertical',
      expect.objectContaining({ name: 'MacBook Pro Microphone 2' }),
      false,
    )
    expect(api.setAudio).not.toHaveBeenCalled()
    expect(setAdding).toHaveBeenCalledWith(null)
  })

  it('does not render a duplicate mic button in Or use one you already have before or during sound inventory load', async () => {
    const pendingSettings = deferred<Record<string, unknown>>()
    const { desk } = makeDesk({
      sources: [{ name: 'Shure MV7 USB', kind: 'coreaudio_input_capture', scenes: [] }],
      wideAudio: [
        {
          name: 'Shure MV7 USB',
          kind: 'coreaudio_input_capture',
          channel: 4,
          volume_db: 0,
          muted: false,
          monitor: 'off',
          global_main: true,
          global_vertical: false,
        },
      ],
      apiOverrides: {
        settings: vi.fn(() => pendingSettings.promise),
      },
    })
    await mountAdd(desk)

    const shureButtonsWhileLoading = [...document.querySelectorAll('button')].filter((b) =>
      /Shure MV7 USB/.test(b.textContent ?? ''),
    )
    expect(shureButtonsWhileLoading).toHaveLength(1)
    expect(document.querySelector('[aria-labelledby="add-reuse-heading"]')).toBeNull()

    await act(async () => pendingSettings.resolve({ device_id: 'mic-shure' }))
    await flushMicrotasks()

    const shureButtonsAfterLoad = [...document.querySelectorAll('button')].filter((b) =>
      /Shure MV7 USB/.test(b.textContent ?? ''),
    )
    expect(shureButtonsAfterLoad).toHaveLength(1)
    expect(shureButtonsAfterLoad[0]!.textContent?.trim()).toBe('Shure MV7 USB')
    expect(document.querySelector('[aria-labelledby="add-reuse-heading"]')).toBeNull()
  })

  it('labels unmatched existing sources in Or use one you already have distinctly as Use <name> (<where>)', async () => {
    const { desk, api } = makeDesk({
      sources: [
        { name: 'Shure MV7 USB', kind: 'coreaudio_input_capture', scenes: [] },
        { name: 'Blue Yeti', kind: 'coreaudio_input_capture', scenes: ['Main'] },
      ],
      settingsByName: {
        'Shure MV7 USB': { device_id: 'mic-shure' },
        'Blue Yeti': { device_id: 'mic-yeti' },
      },
      wideAudio: [
        {
          name: 'Shure MV7 USB',
          kind: 'coreaudio_input_capture',
          channel: 4,
          volume_db: 0,
          muted: false,
          monitor: 'off',
          global_main: true,
          global_vertical: false,
        },
      ],
    })
    await mountAdd(desk)

    const reuseGroup = document.querySelector('[role="group"][aria-labelledby="add-reuse-heading"]')
    expect(reuseGroup).not.toBeNull()
    expect(document.getElementById('add-reuse-heading')?.textContent).toBe(
      'Or use one you already have',
    )
    const yetiBtn = btn('Use Blue Yeti (In Main)')
    expect(yetiBtn).toBeDefined()
    expect(btn(/Shure MV7 USB/)).toBeDefined()
    expect(
      [...document.querySelectorAll('button')].filter((b) =>
        /Shure MV7 USB/.test(b.textContent ?? ''),
      ),
    ).toHaveLength(1)

    await act(async () => yetiBtn!.click())
    await flushMicrotasks()
    expect(api.addExisting).toHaveBeenCalledWith('Vertical', 'Blue Yeti')
  })
})

describe('AddSourceDialog Video device with paired sound', () => {
  const VIDEO_OPTIONS = [
    {
      key: 'device',
      label: 'Device',
      kind: 'list',
      visible: true,
      choices: ['Owl 4K PRO Camera'],
      values: ['0xowl-cam'],
    },
  ]

  const OWL_MIC_OPTIONS = [
    {
      key: 'device_id',
      label: 'Device',
      kind: 'list',
      visible: true,
      choices: ['Default', 'Owl 4K PRO Camera'],
      values: ['default', 'owl-mic-id'],
    },
  ]

  function makeCameraSetup(
    over: {
      sources?: EngineSourceUse[]
      settingsByName?: Record<string, Record<string, unknown>>
      wideAudio?: EngineAudio[]
      apiOverrides?: Record<string, unknown>
    } = {},
  ) {
    const collectionSources: EngineSourceUse[] = [...(over.sources ?? [])]
    const settingsByName: Record<string, Record<string, unknown>> = {
      ...(over.settingsByName ?? {}),
    }
    const takenNames = new Set(['Main', 'Vertical', ...collectionSources.map((s) => s.name)])
    let nextId = 10

    const addSource = vi.fn(
      async (sc: string, s: { kind: string; name: string; settings?: Record<string, unknown> }) => {
        if (takenNames.has(s.name)) {
          throw new ApiError(
            409,
            'studio_name_taken',
            `"${s.name}" is taken: pick another name.`,
            'Scenes and sources share one set of names.',
          )
        }
        takenNames.add(s.name)
        collectionSources.push({ kind: s.kind, name: s.name, scenes: [sc] })
        settingsByName[s.name] = { ...(s.settings ?? {}) }
        return {
          item: { id: nextId++, name: s.name },
          settings: settingsByName[s.name],
          reused: false,
        }
      },
    )

    const { desk, api, refresh, select, setAdding } = makeDesk({
      canvas: 'main',
      scene: 'Main',
      adding: 'camera',
      inputs: [
        { id: 'av_capture_input_v2', name: 'Video Capture Device' },
        { id: 'coreaudio_input_capture', name: 'Audio Input Capture' },
      ],
      sources: collectionSources,
      settingsByName,
      wideAudio: over.wideAudio ?? [],
      apiOverrides: {
        sources: vi.fn(async () => [...collectionSources]),
        settings: vi.fn(async (name: string) => settingsByName[name] ?? {}),
        options: vi.fn(async (kind: string) =>
          kind === 'av_capture_input_v2' ? VIDEO_OPTIONS : OWL_MIC_OPTIONS,
        ),
        defaults: vi.fn(async (kind: string) =>
          kind === 'av_capture_input_v2' ? { device: '' } : { device_id: 'default' },
        ),
        addSource,
        ...over.apiOverrides,
      },
    })
    return { desk, api, collectionSources, addSource, refresh, select, setAdding }
  }

  it('adds both the camera and its paired audio source when camera and mic share the same device name', async () => {
    const { desk, api, collectionSources, addSource, setAdding } = makeCameraSetup()
    await mountAdd(desk)

    await act(async () => btn(/Owl 4K PRO Camera/)!.click())
    await flushMicrotasks()

    const soundLabel = [...document.querySelectorAll('label')].find((l) =>
      l.textContent?.includes('With its sound (Owl 4K PRO Camera)'),
    )
    expect(soundLabel).toBeDefined()
    const soundSwitch = document.getElementById(
      soundLabel!.getAttribute('for')!,
    ) as HTMLButtonElement | null
    expect(soundSwitch).not.toBeNull()
    expect(soundSwitch!.getAttribute('aria-checked')).toBe('false')
    await act(async () => soundSwitch!.click())
    expect(soundSwitch!.getAttribute('aria-checked')).toBe('true')

    await act(async () => btn('Add')!.click())
    await flushMicrotasks()

    expect(addSource).toHaveBeenCalledTimes(2)
    expect(collectionSources).toEqual([
      { kind: 'av_capture_input_v2', name: 'Owl 4K PRO Camera', scenes: ['Main'] },
      { kind: 'coreaudio_input_capture', name: 'Owl 4K PRO Camera 2', scenes: ['Main'] },
    ])
    expect(api.setAudio).toHaveBeenCalledWith('Owl 4K PRO Camera 2', {
      monitor: 'me_and_stream',
    })
    expect(currentToasts().filter((t) => t.tone === 'error')).toHaveLength(0)
    expect(currentToasts().filter((t) => t.tone === 'ok')).toHaveLength(1)
    expect(setAdding).toHaveBeenCalledWith(null)
  })

  async function pickOwlAndEnableSound() {
    await act(async () => btn(/Owl 4K PRO Camera/)!.click())
    await flushMicrotasks()
    const soundLabel = [...document.querySelectorAll('label')].find((l) =>
      l.textContent?.includes('With its sound (Owl 4K PRO Camera)'),
    )
    const soundSwitch = document.getElementById(
      soundLabel!.getAttribute('for')!,
    ) as HTMLButtonElement
    await act(async () => soundSwitch.click())
    await act(async () => btn('Add')!.click())
    await flushMicrotasks()
  }

  it('still picks a free sound name when api.sources returns a stale snapshot or the base name was already taken', async () => {
    const { desk, addSource, collectionSources } = makeCameraSetup({
      sources: [{ kind: 'image_source', name: 'Owl 4K PRO Camera', scenes: ['Main'] }],
      apiOverrides: {
        // Stale snapshot: never reflects newly added camera before sound is added.
        sources: vi.fn(async () => [
          { kind: 'image_source', name: 'Owl 4K PRO Camera', scenes: ['Main'] },
        ]),
      },
    })
    await mountAdd(desk)
    await pickOwlAndEnableSound()

    expect(addSource).toHaveBeenCalledTimes(2)
    expect(collectionSources.map((s) => [s.kind, s.name])).toEqual([
      ['image_source', 'Owl 4K PRO Camera'],
      ['av_capture_input_v2', 'Owl 4K PRO Camera 2'],
      ['coreaudio_input_capture', 'Owl 4K PRO Camera 3'],
    ])
  })

  it('reuses an existing matching mic from another scene and ignores mics whose settings fail to load', async () => {
    const { desk, api, addSource } = makeCameraSetup({
      sources: [
        { kind: 'coreaudio_input_capture', name: 'Broken Mic', scenes: ['Main'] },
        { kind: 'coreaudio_input_capture', name: 'Owl Mic Elsewhere', scenes: ['Other'] },
      ],
      settingsByName: {
        'Owl Mic Elsewhere': { device_id: 'owl-mic-id' },
      },
      apiOverrides: {
        settings: vi.fn(async (name: string) => {
          if (name === 'Broken Mic') throw new Error('offline')
          return name === 'Owl Mic Elsewhere' ? { device_id: 'owl-mic-id' } : {}
        }),
      },
    })
    await mountAdd(desk)
    await pickOwlAndEnableSound()

    expect(addSource).toHaveBeenCalledTimes(1)
    expect(api.addExisting).toHaveBeenCalledWith('Main', 'Owl Mic Elsewhere')
    expect(currentToasts().filter((t) => t.tone === 'error')).toHaveLength(0)
  })

  it('shows an error toast with what failed and what to do instead of silently failing when adding the sound source fails', async () => {
    const { desk, select, refresh, setAdding } = makeCameraSetup({
      apiOverrides: {
        addSource: vi.fn(async (sc: string, s: { kind: string; name: string }) => {
          if (s.kind === 'coreaudio_input_capture') {
            throw new ApiError(422, 'studio_failed', 'Mic device is busy.', 'Close Zoom and retry.')
          }
          return { item: { id: 77, name: s.name }, settings: {}, reused: false }
        }),
      },
    })
    await mountAdd(desk)
    await pickOwlAndEnableSound()

    expect(select).toHaveBeenCalledWith(77)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(setAdding).toHaveBeenCalledWith(null)
    expect(currentToasts().filter((t) => t.tone === 'ok')).toHaveLength(0)
    const errs = currentToasts().filter((t) => t.tone === 'error')
    expect(errs).toHaveLength(1)
    expect(errs[0]!.message).toContain('Owl 4K PRO Camera')
    expect(errs[0]!.message).toContain('sound')
    expect(errs[0]!.hint).toContain('Mic device is busy.')
    expect(errs[0]!.hint).toContain('Sound → Microphone')
  })

  it('shows an error toast if monitoring fails after the sound source was added', async () => {
    const { desk, collectionSources, setAdding } = makeCameraSetup({
      apiOverrides: {
        setAudio: vi.fn(async () => {
          throw new ApiError(422, 'studio_failed', 'Monitor device unavailable.')
        }),
      },
    })
    await mountAdd(desk)
    await pickOwlAndEnableSound()

    expect(collectionSources).toHaveLength(2)
    expect(setAdding).toHaveBeenCalledWith(null)
    expect(currentToasts().filter((t) => t.tone === 'ok')).toHaveLength(0)
    const errs = currentToasts().filter((t) => t.tone === 'error')
    expect(errs).toHaveLength(1)
    expect(errs[0]!.message).toContain('Owl 4K PRO Camera')
    expect(errs[0]!.message).toContain('Owl 4K PRO Camera 2')
    expect(errs[0]!.message).toContain('monitoring')
    expect(errs[0]!.hint).toContain('Monitor device unavailable.')
    expect(errs[0]!.hint).toContain('mixer')
  })

  it('reports an error and never matches an unrelated mic when the mic device value is missing', async () => {
    const { desk, api, addSource } = makeCameraSetup({
      sources: [{ kind: 'coreaudio_input_capture', name: 'Other Mic', scenes: ['Main'] }],
      settingsByName: { 'Other Mic': {} },
      apiOverrides: {
        options: vi.fn(async (kind: string) =>
          kind === 'av_capture_input_v2'
            ? VIDEO_OPTIONS
            : [
                {
                  key: 'device_id',
                  label: 'Device',
                  kind: 'list',
                  visible: true,
                  choices: ['Default', 'Owl 4K PRO Camera'],
                  values: ['default'],
                },
              ],
        ),
      },
    })
    await mountAdd(desk)
    await pickOwlAndEnableSound()

    expect(addSource).toHaveBeenCalledTimes(1)
    expect(api.addExisting).not.toHaveBeenCalled()
    const errs = currentToasts().filter((t) => t.tone === 'error')
    expect(errs).toHaveLength(1)
    expect(errs[0]!.hint).toContain('Owl 4K PRO Camera')
    expect(errs[0]!.hint).toContain('Sound → Microphone')
  })

  it('keeps the disambiguated sound name within the 100-character engine limit', async () => {
    const longName = `Owl ${'X'.repeat(96)}`
    expect([...longName].length).toBe(100)
    const { desk, collectionSources } = makeCameraSetup({
      apiOverrides: {
        options: vi.fn(async (kind: string) => [
          {
            key: kind === 'av_capture_input_v2' ? 'device' : 'device_id',
            label: 'Device',
            kind: 'list',
            visible: true,
            choices: [longName],
            values: [kind === 'av_capture_input_v2' ? '0xlong-cam' : 'long-mic'],
          },
        ]),
      },
    })
    await mountAdd(desk)

    await act(async () => btn(new RegExp(longName))!.click())
    await flushMicrotasks()
    const soundLabel = [...document.querySelectorAll('label')].find((l) =>
      l.textContent?.includes(`With its sound (${longName})`),
    )
    const soundSwitch = document.getElementById(
      soundLabel!.getAttribute('for')!,
    ) as HTMLButtonElement
    await act(async () => soundSwitch.click())
    await act(async () => btn('Add')!.click())
    await flushMicrotasks()

    expect(collectionSources).toHaveLength(2)
    expect([...collectionSources[1]!.name].length).toBeLessThanOrEqual(100)
    expect(collectionSources[1]!.name).toBe(`${longName.slice(0, 98)} 2`)
  })
})
