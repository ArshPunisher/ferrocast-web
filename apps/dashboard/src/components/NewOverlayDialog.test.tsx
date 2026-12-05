import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient, studioEngineApi, type Overlay } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster, currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import { NewOverlayDialog } from './NewOverlayDialog'

let root: Root | null = null
let engine: DemoEngine | null = null

async function flush(turns = 10) {
  for (let i = 0; i < turns; i += 1)
    await act(async () => {
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
}

function setValue(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

const dialog = () => document.body.querySelector<HTMLDialogElement>('dialog[open]')!
const radio = (name: string) =>
  dialog().querySelector<HTMLInputElement>(`input[type="radio"][value="${name}"]`)!
const button = (label: string) =>
  [...dialog().querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === label,
  )!
const field = (label: string) => {
  const l = [...dialog().querySelectorAll<HTMLLabelElement>('label')].find(
    (x) => x.textContent?.trim().startsWith(label) && x.htmlFor,
  )
  return l ? dialog().querySelector<HTMLInputElement>(`#${CSS.escape(l.htmlFor)}`)! : null
}
const click = (el: HTMLElement) => act(async () => el.click())

type Setup = {
  client: FerroClient
  create: ReturnType<typeof vi.spyOn>
  request: ReturnType<typeof vi.spyOn>
  created: Overlay[]
  closed: { n: number }
}

async function mount(
  opts: {
    overlays?: Overlay[]
    studio?: boolean
    studioSize?: [number, number]
    headless?: boolean
  } = {},
): Promise<Setup> {
  // A browser tab has no Studio; the app's window has (`?studioEngine=1` in demo mode).
  engine = new DemoEngine({
    autoplay: false,
    latencyMs: 0,
    ...(opts.studio ? { studioEngine: true } : {}),
  })
  const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
  if (opts.studioSize) {
    const api = studioEngineApi(client)
    const saved = await api.studioSettings()
    await api.setStudioSettings({ ...saved, width: opts.studioSize[0], height: opts.studioSize[1] })
  }
  const create = vi.spyOn(client, 'createOverlay')
  const request = vi.spyOn(client, 'request')
  useLive.setState({
    conn: { client } as never,
    status: (opts.headless ? { headless: true } : null) as never,
  })
  const created: Overlay[] = []
  const closed = { n: 0 }
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => {
    root!.render(
      <>
        <NewOverlayDialog
          open
          onClose={() => (closed.n += 1)}
          overlays={opts.overlays ?? []}
          onCreated={(o) => created.push(o)}
        />
        <Toaster />
      </>,
    )
  })
  await flush()
  return { client, create, request, created, closed }
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  HTMLDialogElement.prototype.showModal ??= function showModal() {
    this.open = true
  }
  HTMLDialogElement.prototype.close ??= function close() {
    this.open = false
  }
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  engine?.dispose()
  engine = null
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  useLive.setState({ conn: null, connectors: null, status: null })
  currentToasts().forEach((t) => dismissToast(t.id))
  location.hash = ''
})

async function existing(): Promise<Overlay[]> {
  const c = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
  return c.overlays()
}

describe('NewOverlayDialog (S6: size first)', () => {
  it('starts on 1080p and Blank, and creates a 1920 x 1080 overlay with the name', async () => {
    const { create, created } = await mount()
    expect(radio('1080p').checked).toBe(true)
    expect(radio('blank').checked).toBe(true)
    await act(async () => setValue(field('Name')!, '  Starting soon  '))
    await click(button('Create'))
    await flush()
    expect(create).toHaveBeenCalledWith('Starting soon', 'blank', { width: 1920, height: 1080 })
    expect(created).toHaveLength(1)
    expect([created[0]!.width, created[0]!.height]).toEqual([1920, 1080])
    expect(currentToasts().some((t) => t.message.includes('Starting soon'))).toBe(true)
  })

  it('offers 1440p, 720p, Vertical and Custom with their sizes written out', async () => {
    await mount()
    const text = dialog().textContent!
    for (const s of ['2560 × 1440', '1280 × 720', '1080 × 1920', 'Custom', 'width × height'])
      expect(text).toContain(s)
    // 4 sizes + Custom (no Match my Studio in a browser tab) and 3 ways to start.
    expect(dialog().querySelectorAll('input[type="radio"]').length).toBe(8)
  })

  it('Vertical sends 1080 x 1920', async () => {
    const { create, created } = await mount()
    await click(radio('vertical'))
    await act(async () => setValue(field('Name')!, 'Phone'))
    await click(button('Create'))
    await flush()
    expect(create).toHaveBeenCalledWith('Phone', 'blank', { width: 1080, height: 1920 })
    expect([created[0]!.width, created[0]!.height]).toEqual([1080, 1920])
  })

  it('Custom says what is wrong inline and only sends a good size', async () => {
    const { create, created } = await mount()
    await act(async () => setValue(field('Name')!, 'Wide'))
    await click(radio('custom'))
    expect(field('Width')).not.toBeNull()
    const set = async (w: string, h: string) => {
      await act(async () => setValue(field('Width')!, w))
      await act(async () => setValue(field('Height')!, h))
    }
    const alertText = () => dialog().querySelector('p[role="alert"]')?.textContent ?? ''
    await set('100', '100')
    expect(alertText()).toContain('between 320×180 and 7680×4320')
    await click(button('Create'))
    await set('abc', '1080')
    expect(alertText()).toContain('whole numbers')
    await set('', '')
    expect(alertText()).toContain('width and a height')
    await set('7681', '1080')
    expect(alertText()).toContain('between 320×180')
    await set('12.5', '720')
    expect(alertText()).toContain('whole numbers')
    expect(create).not.toHaveBeenCalled()
    await set('1280', '720')
    expect(alertText()).toBe('')
    await click(button('Create'))
    await flush()
    expect(create).toHaveBeenCalledWith('Wide', 'blank', { width: 1280, height: 720 })
    expect([created[0]!.width, created[0]!.height]).toEqual([1280, 720])
  })

  it('shows Match my Studio with the saved canvas when there is a Studio', async () => {
    const { create } = await mount({ studio: true, studioSize: [2560, 1440] })
    expect(radio('studio')).not.toBeNull()
    expect(radio('studio').closest('label')!.textContent).toContain('2560 × 1440')
    expect(dialog().textContent).toContain('Your Studio is 2560 × 1440')
    await click(radio('studio'))
    await act(async () => setValue(field('Name')!, 'Like studio'))
    await click(button('Create'))
    await flush()
    expect(create).toHaveBeenCalledWith('Like studio', 'blank', { width: 2560, height: 1440 })
  })

  it('leaves Match my Studio out when no Studio is known', async () => {
    await mount()
    expect(dialog().querySelector('input[value="studio"]')).toBeNull()
    expect(dialog().textContent).not.toContain('Your Studio is')
    expect(dialog().textContent).toContain('Pick its size.')
  })

  it('on the headless server the Studio canvas is not asked for', async () => {
    const { request } = await mount({ headless: true })
    expect(
      request.mock.calls.some(([, path]: unknown[]) =>
        String(path).includes('/studio/engine/settings'),
      ),
    ).toBe(false)
    expect(dialog().querySelector('input[value="studio"]')).toBeNull()
    expect(dialog().textContent).toContain('Pick its size.')
  })

  it('Copy one sends the chosen overlay and its picture of the size', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const list = await existing()
    engine.dispose()
    const pick = list[1] ?? list[0]!
    const { create, created } = await mount({ overlays: list })
    await click(radio('copy'))
    const select = dialog().querySelector<HTMLSelectElement>('select')!
    expect(select.options.length).toBe(list.length)
    await act(async () => {
      select.value = pick.id
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await click(radio('720p'))
    await act(async () => setValue(field('Name')!, 'Copy of one'))
    await click(button('Create'))
    await flush()
    expect(create).toHaveBeenCalledWith('Copy of one', undefined, {
      width: 1280,
      height: 720,
      copyFromId: pick.id,
    })
    expect([created[0]!.width, created[0]!.height]).toEqual([1280, 720])
    expect(created[0]!.widgets.length).toBe(pick.widgets.length)
  })

  it('does not keep the last Studio size when it opens again, and waits for the fresh one', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, studioEngine: true })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const api = studioEngineApi(client)
    const saved = await api.studioSettings()
    await api.setStudioSettings({ ...saved, width: 2560, height: 1440 })
    const create = vi.spyOn(client, 'createOverlay')
    useLive.setState({ conn: { client } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const render = (open: boolean) =>
      act(async () => {
        root!.render(
          <NewOverlayDialog open={open} onClose={() => {}} overlays={[]} onCreated={() => {}} />,
        )
      })
    await render(true)
    await flush()
    expect(radio('studio').closest('label')!.textContent).toContain('2560 × 1440')
    await render(false)

    // The next lookup is slow, and the Studio has changed meanwhile.
    const real = client.request.bind(client)
    let answer!: (v: unknown) => void
    let slow = true
    vi.spyOn(client, 'request').mockImplementation(((
      m: string,
      path: string,
      ...rest: unknown[]
    ) =>
      slow && path.includes('studio/engine/settings')
        ? new Promise((r) => (answer = r))
        : (real as (...a: unknown[]) => unknown)(m, path, ...rest)) as never)
    await render(true)
    await flush(3)
    // Until the fresh size arrives there is no card to pick, so no old size can be sent.
    expect(dialog().querySelector('input[value="studio"]')).toBeNull()
    expect(dialog().textContent).not.toContain('Your Studio is 2560')
    await act(async () => answer({ ...saved, width: 1280, height: 720 }))
    await flush()
    expect(radio('studio').closest('label')!.textContent).toContain('1280 × 720')

    // A closed dialog and a reply the engine would refuse: no card, not the one from before.
    await render(false)
    await render(true)
    await flush(3)
    await act(async () => answer({ ...saved, width: 0, height: 0 }))
    await flush()
    expect(dialog().querySelector('input[value="studio"]')).toBeNull()
    slow = false
    expect(create).not.toHaveBeenCalled()
  })

  it('has Copy one off when there is nothing to copy', async () => {
    await mount({ overlays: [] })
    expect(radio('copy').disabled).toBe(true)
  })

  it('From a theme opens the gallery without making an overlay', async () => {
    const { create, closed } = await mount()
    await click(radio('theme'))
    expect(field('Name')).toBeNull()
    expect(button('Choose a theme')).toBeTruthy()
    await click(button('Choose a theme'))
    expect(create).not.toHaveBeenCalled()
    expect(closed.n).toBe(1)
    expect(location.hash).toBe('#/store?kind=theme')
  })

  it('From a theme opens the gallery on Vertical when the size is vertical', async () => {
    const { closed } = await mount()
    await click(radio('vertical'))
    await click(radio('theme'))
    await click(button('Choose a theme'))
    expect(closed.n).toBe(1)
    expect(location.hash).toBe('#/store?kind=theme&orientation=vertical')
  })

  it('From a theme opens the plain gallery for a wide size', async () => {
    await mount()
    await click(radio('720p'))
    await click(radio('theme'))
    await click(button('Choose a theme'))
    expect(location.hash).toBe('#/store?kind=theme')
  })

  it("asks for a name and shows the engine's name clash under the name", async () => {
    const list = await (async () => {
      engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
      const l = await existing()
      engine.dispose()
      return l
    })()
    const { create, created } = await mount({ overlays: list })
    await click(button('Create'))
    expect(dialog().textContent).toContain('Give it a name')
    expect(create).not.toHaveBeenCalled()
    await act(async () => setValue(field('Name')!, list[0]!.name))
    await click(button('Create'))
    await flush()
    expect(dialog().textContent).toContain('already have an overlay called')
    expect(created).toHaveLength(0)
  })
})
