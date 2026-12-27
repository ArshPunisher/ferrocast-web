// @vitest-environment jsdom
// A design save carries the copy it was loaded from. When another screen saved first the save
// is refused (409 design_changed): the draft stays, a notice offers Reload, and Reload (after a
// yes) brings the latest.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FerroClient,
  baseLook,
  newAlertDesign,
  type AlertDesign,
  type Design,
} from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import { newCustomRule } from '../lib/custom-rules'
import { AlertsEditor } from './AlertsEditor'
import { AlertDesigner, Designer, useDesignSave } from './Designer'

// The preview stage, the timeline, the layout and motion editors draw a lot and take no part in saving:
// they are left blank so these tests spend their time on the save and revision code.
vi.mock('../components/design/DesignStage', () => ({ DesignStage: () => null }))
vi.mock('../components/layout/LayoutEditor', async (orig) => ({
  ...(await orig<typeof import('../components/layout/LayoutEditor')>()),
  LayoutEditor: () => null,
}))
vi.mock('../components/design/Timeline', () => ({ Timeline: () => null }))
vi.mock('../components/design/motion', async (orig) => ({
  ...(await orig<typeof import('../components/design/motion')>()),
  MotionSection: () => null,
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushTicks(turns = 40, until?: () => boolean): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    if (until?.()) return
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 5))
    })
  }
}

function typeInto(el: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const button = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === text,
  )

describe('Designer: a save that another screen got ahead of', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null

  beforeAll(() => {
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (!window.matchMedia) {
      window.matchMedia = (() => ({
        matches: false,
        media: '',
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia
    }
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute('open')
    }
    Element.prototype.animate ??= (() => ({
      cancel: () => {},
      finish: () => {},
      pause: () => {},
      play: () => {},
      finished: Promise.resolve(),
    })) as unknown as typeof Element.prototype.animate
  })

  beforeEach(() => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true, designs: BUILTINS })
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    localStorage.clear()
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    vi.restoreAllMocks()
  })

  async function open(id: string) {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <Designer id={id} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(60, () => !!host.querySelector('input[aria-label="Design name"]'))
    return { client, host }
  }

  const nameInput = (host: HTMLElement) =>
    host.querySelector<HTMLInputElement>('input[aria-label="Design name"]')!

  const kinds: [string, () => Promise<Design>][] = [
    [
      'alert',
      async () => {
        const c = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
        return c.createDesign(newAlertDesign('Mine'))
      },
    ],
    [
      'theme',
      async () => {
        const c = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
        return c.duplicateDesign('builtin.forge')
      },
    ],
  ]

  /** An editor with an unsaved rename, and another screen that saved the same design first. */
  async function staleEditor(make: () => Promise<Design>) {
    const made = await make()
    const { client, host } = await open(made.id)
    const saveSpy = vi.spyOn(client, 'saveDesign')
    await act(async () => typeInto(nameInput(host), 'My edit'))
    const other = await client.design(made.id)
    await client.saveDesign({ ...other, name: 'Other screen' })
    saveSpy.mockClear()
    return { made, client, host, saveSpy }
  }
  const staleNotice = (host: HTMLElement) =>
    host.querySelector<HTMLElement>('[data-testid="design-stale"]')

  it.each(kinds)(
    'a %s design: the save sends the loaded copy and is refused when stale, keeping the draft',
    async (_kind, make) => {
      const { made, client, host, saveSpy } = await staleEditor(make)

      await act(async () => button(host, 'Save')!.click())
      await flushTicks(40, () => !!staleNotice(host))
      expect(saveSpy).toHaveBeenCalledTimes(1)
      expect(saveSpy.mock.calls[0]![1]).toBe(made.updated_at)
      expect(staleNotice(host)!.textContent).toContain('changed in another screen')
      // Nothing was written, and the draft is still there.
      expect((await client.design(made.id)).name).toBe('Other screen')
      expect(nameInput(host).value).toBe('My edit')
    },
  )

  it.each(kinds)(
    'a %s design: Reload asks first, Keep editing keeps the draft, and Reload brings the latest',
    async (_kind, make) => {
      const { host } = await staleEditor(make)
      await act(async () => button(host, 'Save')!.click())
      await flushTicks(40, () => !!staleNotice(host))
      const notice = staleNotice(host)!

      await act(async () => button(notice, 'Reload')!.click())
      const dialog = host.ownerDocument.querySelector('dialog[open]')!
      expect(dialog.textContent).toContain('Your unsaved edits here will be replaced')
      await act(async () => button(dialog as HTMLElement, 'Keep editing')!.click())
      await flushTicks(3)
      expect(nameInput(host).value).toBe('My edit')

      await act(async () => button(notice, 'Reload')!.click())
      await act(async () =>
        button(host.ownerDocument.querySelector('dialog[open]') as HTMLElement, 'Reload')!.click(),
      )
      await flushTicks(40, () => nameInput(host).value === 'Other screen')
      expect(nameInput(host).value).toBe('Other screen')
      expect(staleNotice(host)).toBeNull()
    },
  )

  it.each(kinds)(
    'a %s design: after Reload the next saves land one after another (no self-conflict)',
    async (_kind, make) => {
      const { made, client, host, saveSpy } = await staleEditor(make)
      await act(async () => button(host, 'Save')!.click())
      await flushTicks(40, () => !!staleNotice(host))
      await act(async () => button(staleNotice(host)!, 'Reload')!.click())
      await act(async () =>
        button(host.ownerDocument.querySelector('dialog[open]') as HTMLElement, 'Reload')!.click(),
      )
      await flushTicks(40, () => nameInput(host).value === 'Other screen')

      saveSpy.mockClear()
      await act(async () => typeInto(nameInput(host), 'Second try'))
      await act(async () => button(host, 'Save')!.click())
      await flushTicks(
        40,
        () => saveSpy.mock.results.length > 0 && button(host, 'Save')?.disabled === true,
      )
      expect((await client.design(made.id)).name).toBe('Second try')
      await act(async () => typeInto(nameInput(host), 'Third try'))
      await act(async () => button(host, 'Save')!.click())
      await flushTicks(
        40,
        () => saveSpy.mock.calls.length === 2 && button(host, 'Save')?.disabled === true,
      )
      expect((await client.design(made.id)).name).toBe('Third try')
      expect(staleNotice(host)).toBeNull()
    },
  )

  /** A Save whose request is held until `release()`, so a second press can come while it is in flight. */
  function holdNextSave(client: FerroClient) {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const realSave = client.saveDesign.bind(client)
    const saveSpy = vi.spyOn(client, 'saveDesign').mockImplementationOnce(async (...args) => {
      await gate
      return realSave(...args)
    })
    return { saveSpy, release }
  }

  it('pressing Save twice while a save is in flight saves once (no self-409)', async () => {
    const made = await kinds[0]![1]()
    const { client, host } = await open(made.id)
    await act(async () => typeInto(nameInput(host), 'Double-click guard'))
    const { saveSpy, release } = holdNextSave(client)
    await act(async () => {
      button(host, 'Save')!.click()
      button(host, 'Save')!.click()
    })
    await flushTicks(3)
    expect(saveSpy).toHaveBeenCalledTimes(1)
    await act(async () => release())
    await flushTicks(40, () => button(host, 'Save')?.disabled === true)
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[data-testid="design-stale"]')).toBeNull()
    expect((await client.design(made.id)).name).toBe('Double-click guard')
  })

  it('Send test while a save is in flight waits: no second save, no self-409', async () => {
    const made = await kinds[0]![1]()
    const { client, host } = await open(made.id)
    await act(async () => typeInto(nameInput(host), 'Test guard'))
    const { saveSpy, release } = holdNextSave(client)
    const sendSpy = vi.spyOn(client, 'testAlert')

    await flushTicks(10, () => button(host, 'Send to stream')?.disabled === false)
    expect(button(host, 'Send to stream')?.disabled).toBe(false)
    await act(async () => {
      button(host, 'Save')!.click()
      button(host, 'Send to stream')?.click()
    })
    await flushTicks(3)
    expect(saveSpy).toHaveBeenCalledTimes(1)
    // The held save blocks the stream request: nothing was sent while it is in flight.
    expect(sendSpy).not.toHaveBeenCalled()
    expect(button(host, 'Send to stream')?.disabled).toBe(true)

    await act(async () => release())
    await flushTicks(40, () => button(host, 'Save')?.disabled === true)
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[data-testid="design-stale"]')).toBeNull()
    expect((await client.design(made.id)).name).toBe('Test guard')
  })

  it.each(kinds)(
    'a %s design: edits made while Save is in flight are kept and the next Save uses the new revision',
    async (_kind, make) => {
      const made = await make()
      const { client, host } = await open(made.id)

      await act(async () => typeInto(nameInput(host), 'First save'))

      let release!: () => void
      const gate = new Promise<void>((r) => (release = r))
      const realSave = client.saveDesign.bind(client)
      const saveSpy = vi.spyOn(client, 'saveDesign').mockImplementationOnce(async (...args) => {
        await gate
        return realSave(...args)
      })

      await act(async () => button(host, 'Save')!.click())
      await flushTicks(3, () => saveSpy.mock.calls.length === 1)

      // Edit the name while the first save is still in flight.
      await act(async () => typeInto(nameInput(host), 'Edited while saving'))
      expect(nameInput(host).value).toBe('Edited while saving')

      await act(async () => {
        release()
      })
      await flushTicks(40, () => !button(host, 'Save')?.hasAttribute('aria-busy'))

      // The mid-save edit stays instead of being overwritten by h.reset(d).
      expect(nameInput(host).value).toBe('Edited while saving')
      const saveBtn = button(host, 'Save')!
      expect(saveBtn).toBeDefined()
      expect(saveBtn.disabled).toBe(false)

      await act(async () => saveBtn.click())
      await flushTicks(
        40,
        () => saveSpy.mock.calls.length === 2 && button(host, 'Save')?.disabled === true,
      )
      expect(saveSpy).toHaveBeenCalledTimes(2)
      expect(saveSpy.mock.calls[1]![1]).toBeGreaterThan(made.updated_at)
      expect(host.querySelector('[data-testid="design-stale"]')).toBeNull()
      expect((await client.design(made.id)).name).toBe('Edited while saving')
    },
  )
})

describe('AlertDesigner: header Reset button and no built-in note', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null

  beforeEach(() => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true, designs: BUILTINS })
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    localStorage.clear()
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    vi.restoreAllMocks()
  })

  async function mountEditor(ui: React.ReactElement, waitFor: (host: HTMLElement) => boolean) {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          {ui}
          <Toaster />
        </>,
      )
    })
    await flushTicks(80, () => waitFor(host))
    return { client, host }
  }

  it('places Reset in the header action row left of Undo, removes built-in-note, and resets on click', async () => {
    const { host } = await mountEditor(
      <Designer id="builtin.sparky-peeks" />,
      (h) => !!h.querySelector('[data-testid="alerts-header-actions"]'),
    )

    expect(host.querySelector('[data-testid="built-in-note"]')).toBeNull()
    expect(host.textContent).not.toContain('Built-in. Apply saves your own copy.')

    const actions = host.querySelector('[data-testid="alerts-header-actions"]')!
    const inspector = host.querySelector('#designer-pane')
    const reset = actions.querySelector<HTMLButtonElement>('button[aria-label="Reset to default"]')!
    expect(reset).not.toBeNull()
    expect(inspector?.querySelector('button[aria-label="Reset to default"]')).toBeNull()
    expect(reset.disabled).toBe(true)
    expect(reset.getAttribute('aria-describedby')).toBe('reset-hint')
    expect(reset.title).toContain('Sparky peeks')
    expect(host.querySelector('#reset-hint')?.textContent).toContain('Sparky peeks')

    const labels = [...actions.querySelectorAll('button')].map(
      (b) => b.getAttribute('aria-label') || b.textContent?.trim(),
    )
    expect(labels).toEqual(['Reset to default', 'Undo', 'Redo', 'Discard', 'Save', 'Apply'])

    await act(async () => button(host, 'Image left')!.click())
    expect(reset.disabled).toBe(false)
    expect(button(host, 'Image left')!.getAttribute('aria-pressed')).toBe('true')

    await act(async () => reset.click())
    expect(reset.disabled).toBe(true)
    expect(button(host, 'Image above')!.getAttribute('aria-pressed')).toBe('true')
  })

  it('hides Reset when there is no resetSource (scratch design without character)', async () => {
    const c = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const scratch = await c.createDesign(
      newAlertDesign('Scratch', {
        ...baseLook(),
        media: { ...baseLook().media, kind: 'none', graphic: null },
      }),
    )
    const { host } = await mountEditor(
      <Designer id={scratch.id} />,
      (h) => !!h.querySelector('[data-testid="alerts-header-actions"]'),
    )
    expect(host.querySelector('button[aria-label="Reset to default"]')).toBeNull()
  })

  it('hides Reset in custom rule mode', async () => {
    const c = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const existing = await c.alertRules()
    const rule = newCustomRule(
      'follow',
      'VIP follow',
      existing.map((r) => r.id),
    )
    await c.createAlertRule(rule)
    const { host } = await mountEditor(
      <AlertsEditor ruleId={rule.id} />,
      (h) => !!h.querySelector('[data-testid="alerts-header-actions"]'),
    )
    expect(host.querySelector('[data-testid="custom-rule-name"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="Reset to default"]')).toBeNull()
  })

  it('reads cloud-modified built-ins for Reset and character switch, and records origin.source on Save', async () => {
    const cloudPeeks = structuredClone(
      BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-peeks')!,
    )
    cloudPeeks.name = 'Sparky Peeks Cloud'
    cloudPeeks.content.events.follow!.variations[0]!.look.colors.highlight = '#22c55e'

    const cloudBurst = structuredClone(
      BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.spark-burst')!,
    )
    cloudBurst.name = 'Spark Burst Cloud'
    cloudBurst.content.events.follow!.variations[0]!.look.colors.highlight = '#eab308'

    engine?.dispose()
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      setupDone: true,
      designs: [cloudPeeks, cloudBurst],
    })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const copy = await client.duplicateDesign('builtin.sparky-peeks')
    if (copy.kind !== 'alert') throw new Error('expected alert copy')
    expect(copy.origin.source).toBe('builtin.sparky-peeks')

    // Simulate cloud rename after copy was created: origin.source still resolves Reset.
    cloudPeeks.name = 'Sparky Peeks Renamed'
    engine.dispose()
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      setupDone: true,
      designs: [cloudPeeks, cloudBurst],
    })
    const c2 = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const savedCopy = await c2.createDesign({
      ...copy,
      name: 'Renamed Copy',
      content: {
        ...copy.content,
        events: {
          ...copy.content.events,
          follow: {
            variations: [
              {
                ...copy.content.events.follow!.variations[0]!,
                look: {
                  ...copy.content.events.follow!.variations[0]!.look,
                  layout: 'left',
                  media: { kind: 'emblem', ref: null },
                },
              },
            ],
          },
        },
      },
    })

    const { host } = await mountEditor(
      <Designer id={savedCopy.id} />,
      (h) => !!h.querySelector('[data-testid="alerts-header-actions"]'),
    )
    const actions = host.querySelector('[data-testid="alerts-header-actions"]')!
    const reset = actions.querySelector<HTMLButtonElement>('button[aria-label="Reset to default"]')!
    expect(reset.title).toContain('Sparky Peeks Renamed')
    expect(reset.disabled).toBe(false)

    await act(async () => reset.click())
    expect(reset.disabled).toBe(true)

    // Switch character via radio button -> picks up cloudBurst (#eab308) and toast name.
    const burstBtn = host.querySelector<HTMLButtonElement>('button[data-character="spark-burst"]')!
    await act(async () => burstBtn.click())
    expect(document.body.textContent).toContain('Spark Burst Cloud')
  })

  it('records origin.source when saving a built-in copy and degrades cleanly when only Sparky peeks is offline', async () => {
    const peeks = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-peeks')!
    engine?.dispose()
    engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      setupDone: true,
      designs: [peeks],
    })
    const { host } = await mountEditor(
      <Designer id="builtin.sparky-peeks" />,
      (h) => !!h.querySelector('[data-testid="alerts-header-actions"]'),
    )

    // Only Sparky peeks exists offline; picking Spark burst switches graphic cleanly without failing.
    const burstBtn = host.querySelector<HTMLButtonElement>('button[data-character="spark-burst"]')!
    await act(async () => burstBtn.click())
    expect(burstBtn.getAttribute('aria-checked')).toBe('true')

    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const beforeIds = new Set((await client.designs('alert')).map((d) => d.id))
    await act(async () => button(host, 'Save')!.click())
    await flushTicks(40, () => false)

    const after = await client.designs('alert')
    const created = after.find((d) => !beforeIds.has(d.id))
    expect(created).toBeDefined()
    expect(created?.origin).toEqual({
      type: 'duplicate',
      from: peeks.name,
      source: 'builtin.sparky-peeks',
    })
  })

  it('retries a failed alert catalogue request in AlertsEditor without discarding unsaved edits', async () => {
    const cloudPeeks = BUILTINS.find((d): d is AlertDesign => d.id === 'builtin.sparky-peeks')!
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const copy = (await client.duplicateDesign(cloudPeeks.id)) as AlertDesign
    const editedCopy = await client.createDesign({
      ...copy,
      name: 'Custom Draft Test',
      content: {
        ...copy.content,
        events: {
          ...copy.content.events,
          follow: {
            variations: [
              {
                ...copy.content.events.follow!.variations[0]!,
                look: {
                  ...copy.content.events.follow!.variations[0]!.look,
                  layout: 'left',
                  media: { kind: 'emblem', ref: null },
                },
              },
            ],
          },
        },
      },
    })

    const realDesigns = client.designs.bind(client)
    let failNext = true
    let resolveRetry: (() => void) | null = null
    const designsSpy = vi.spyOn(client, 'designs').mockImplementation(async (kind) => {
      if (kind === 'alert' && failNext) {
        failNext = false
        throw new Error('temporary network hiccup')
      }
      if (kind === 'alert') {
        await new Promise<void>((r) => {
          resolveRetry = r
        })
      }
      return realDesigns(kind)
    })

    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertsEditor designId={editedCopy.id} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(80, () => !!host.querySelector('[data-testid="alert-presets-retry"]'))

    expect(host.querySelector('[data-testid="alert-presets-retry"]')).not.toBeNull()
    expect(host.querySelector('button[aria-label="Reset to default"]')).toBeNull()

    // Editing stays available and unsaved edits survive clicking Retry presets even while in-flight.
    const designName = host.querySelector<HTMLInputElement>('input[aria-label="Design name"]')!
    await act(async () => typeInto(designName, 'My unsaved edit'))
    expect(button(host, 'Save')!.disabled).toBe(false)

    await act(async () => {
      button(host.querySelector('[data-testid="alert-presets-retry"]')!, 'Retry presets')!.click()
    })
    // While the retry is in flight, AlertDesigner remains mounted (not replaced by Skeleton).
    expect(designName.isConnected).toBe(true)
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Design name"]')!.value).toBe(
      'My unsaved edit',
    )

    await act(async () => {
      resolveRetry?.()
    })
    await flushTicks(80, () => !!host.querySelector('button[aria-label="Reset to default"]'))

    expect(designsSpy.mock.calls.filter(([kind]) => kind === 'alert')).toHaveLength(2)
    expect(host.querySelector('[data-testid="alert-presets-retry"]')).toBeNull()
    expect(designName.isConnected).toBe(true)
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Design name"]')!.value).toBe(
      'My unsaved edit',
    )
    expect(button(host, 'Save')!.disabled).toBe(false)
    expect(
      host.querySelector<HTMLButtonElement>('button[aria-label="Reset to default"]')!.disabled,
    ).toBe(false)
  })
})

describe('AlertDesigner: resizable side drawers', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null
  const origMatchMedia = window.matchMedia

  function mockViewport(width: number) {
    vi.stubGlobal('innerWidth', width)
    window.matchMedia = ((query: string) => {
      const minMatch = /\(min-width:\s*(\d+)px\)/.exec(query)
      const maxMatch = /\(max-width:\s*(\d+)px\)/.exec(query)
      const matches = minMatch
        ? width >= Number(minMatch[1])
        : maxMatch
          ? width <= Number(maxMatch[1])
          : false
      return {
        matches,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }
    }) as unknown as typeof window.matchMedia
  }

  beforeEach(() => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true, designs: BUILTINS })
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    localStorage.clear()
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    window.matchMedia = origMatchMedia
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  async function mountWide(width: number) {
    mockViewport(width)
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <Designer id="builtin.sparky-peeks" />
          <Toaster />
        </>,
      )
    })
    await flushTicks(80, () => !!host.querySelector('[data-testid="alerts-editor"]'))
    return host
  }

  it('renders both resize handles at 1440px, enforces [200..360] / [300..520], 55% stage share, and persists', async () => {
    const host = await mountWide(1440)
    const editor = host.querySelector<HTMLElement>('[data-testid="alerts-editor"]')!
    const left = host.querySelector<HTMLElement>(
      '[role="separator"][aria-label="Resize the events column"]',
    )!
    const right = host.querySelector<HTMLElement>(
      '[role="separator"][aria-label="Resize the inspector column"]',
    )!
    expect(left).not.toBeNull()
    expect(right).not.toBeNull()
    expect(left.getAttribute('aria-valuemin')).toBe('200')
    expect(left.getAttribute('aria-valuemax')).toBe('360')
    expect(left.getAttribute('aria-valuenow')).toBe('232')
    expect(right.getAttribute('aria-valuemin')).toBe('300')
    expect(right.getAttribute('aria-valuemax')).toBe('467')
    expect(right.getAttribute('aria-valuenow')).toBe('440')
    expect(editor.style.getPropertyValue('--col-l')).toBe('232px')
    expect(editor.style.getPropertyValue('--col-r')).toBe('440px')

    // Narrow right via Home (300), then left End can reach 360 while centre >= 380.
    await act(async () => {
      right.focus()
      right.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    expect(right.getAttribute('aria-valuenow')).toBe('300')
    expect(localStorage.getItem('fc-alerts-dock-right')).toBe('300')
    expect(left.getAttribute('aria-valuemax')).toBe('360')

    await act(async () => {
      left.focus()
      left.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(left.getAttribute('aria-valuenow')).toBe('360')
    expect(localStorage.getItem('fc-alerts-dock-left')).toBe('360')
    // Right max now clamps to round((1332 - 360) * 0.45) - 28 = 409 to keep 55% stage share.
    expect(right.getAttribute('aria-valuemax')).toBe('409')
  })

  it('gives left handle room at 1280px and preserves larger saved right width when dragged while squeezed', async () => {
    localStorage.setItem('fc-alerts-dock-right', '460')
    const host = await mountWide(1280)
    const left = host.querySelector<HTMLElement>(
      '[role="separator"][aria-label="Resize the events column"]',
    )!
    const right = host.querySelector<HTMLElement>(
      '[role="separator"][aria-label="Resize the inspector column"]',
    )!
    expect(left.getAttribute('aria-valuemin')).toBe('200')
    expect(left.getAttribute('aria-valuemax')).toBe('360')
    expect(left.getAttribute('aria-valuenow')).toBe('232')
    expect(right.getAttribute('aria-valuenow')).toBe('395')
    expect(right.getAttribute('aria-valuemax')).toBe('395')

    right.setPointerCapture = () => {}
    await act(async () => {
      right.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 800, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 760, bubbles: true }))
      window.dispatchEvent(new MouseEvent('pointerup', { clientX: 760, bubbles: true }))
    })
    expect(right.getAttribute('aria-valuenow')).toBe('395')
    expect(localStorage.getItem('fc-alerts-dock-right')).toBe('460')
  })

  it('omits handles at 1024px and 375px stacked layouts without overwriting stored widths', async () => {
    localStorage.setItem('fc-alerts-dock-left', '320')
    localStorage.setItem('fc-alerts-dock-right', '480')
    for (const vw of [1024, 375]) {
      const host = await mountWide(vw)
      expect(host.querySelectorAll('[role="separator"][aria-orientation="vertical"]')).toHaveLength(
        0,
      )
      expect(localStorage.getItem('fc-alerts-dock-left')).toBe('320')
      expect(localStorage.getItem('fc-alerts-dock-right')).toBe('480')
      await act(async () => root?.unmount())
      root = null
      host.remove()
    }
  })
})

describe('AlertDesigner: save omission & key-order-independent dirty (regressions #7 & #8)', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null
  const origMatchMedia = window.matchMedia

  beforeEach(() => {
    window.matchMedia = (() => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true, designs: BUILTINS })
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    localStorage.clear()
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    window.matchMedia = origMatchMedia
    vi.restoreAllMocks()
  })

  it('useDesignSave sends stripped candidate (omits default text_width/text_lines) on PUT (regression #7)', async () => {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const created = (await client.createDesign(newAlertDesign('StripPutTest'))) as AlertDesign
    const draft = structuredClone(created)
    draft.content.events.follow!.variations[0]!.look.text_width = 'normal'
    draft.content.events.follow!.variations[0]!.look.text_lines = 2

    const saveSpy = vi.spyOn(client, 'saveDesign')
    const onSaved = vi.fn()
    let doSave!: (d: Design) => Promise<Design | undefined>

    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const Harness = () => {
      const { save } = useDesignSave(created, onSaved, async () => undefined)
      doSave = save
      return null
    }
    await act(async () => {
      root!.render(
        <>
          <Harness />
          <Toaster />
        </>,
      )
    })

    await act(async () => {
      await doSave(draft)
    })
    expect(saveSpy).toHaveBeenCalledTimes(1)
    const sent = saveSpy.mock.calls[0]![0] as AlertDesign
    const sentLook = sent.content.events.follow!.variations[0]!.look
    expect('text_width' in sentLook).toBe(false)
    expect('text_lines' in sentLook).toBe(false)
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved.mock.calls[0]![1]).toBe(draft)
  })

  it('dirty stays false when toggling Narrow -> Normal -> Narrow on a Rust-ordered loaded design (regression #8)', async () => {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const base = newAlertDesign('RustOrder') as AlertDesign
    const baseLookVal = base.content.events.follow!.variations[0]!.look
    base.content.events.follow!.variations[0]!.look = {
      layout: baseLookVal.layout,
      frame: baseLookVal.frame,
      media: baseLookVal.media,
      media_size: baseLookVal.media_size,
      text_width: 'narrow',
      font: baseLookVal.font,
      colors: baseLookVal.colors,
      plate: baseLookVal.plate,
      shadow: baseLookVal.shadow,
      outline: baseLookVal.outline,
      offsets: baseLookVal.offsets,
      anim: baseLookVal.anim,
      ...(baseLookVal.motion !== undefined ? { motion: baseLookVal.motion } : {}),
      sound: baseLookVal.sound,
      tts: baseLookVal.tts,
      title: baseLookVal.title,
      body: baseLookVal.body,
      duration_ms: baseLookVal.duration_ms,
      brand: baseLookVal.brand,
      css: baseLookVal.css,
    }
    const created = (await client.createDesign(base)) as AlertDesign

    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertDesigner
            design={created}
            onSaved={() => {}}
            onReload={async () => {}}
            alerts={{
              event: 'follow',
              liveId: null,
              adopt: async () => {},
              apply: async () => {},
              rules: await client.alertRules(),
              onRules: () => {},
              onRuleSaved: () => {},
              media: [],
            }}
          />
          <Toaster />
        </>,
      )
    })
    await flushTicks(60, () => !!host.querySelector('[role="tab"]'))
    const textTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (b) => b.textContent?.trim() === 'Text',
    )!
    await act(async () => textTab.click())

    const wGroup = host.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Text width"]')!
    const pick = (label: string) =>
      [...wGroup.querySelectorAll('label')]
        .find((l) => l.textContent?.trim() === label)!
        .querySelector<HTMLInputElement>('input[type="radio"]')!

    expect(button(host, 'Save')!.disabled).toBe(true)
    await act(async () => pick('Normal').click())
    expect(button(host, 'Save')!.disabled).toBe(false)
    await act(async () => pick('Narrow').click())
    expect(button(host, 'Save')!.disabled).toBe(true)
    expect(button(host, 'Discard')!.disabled).toBe(true)
  })

  it('renders LayoutArt across all layouts without React key warnings', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const created = (await client.createDesign(
      newAlertDesign('Key check', baseLook()),
    )) as AlertDesign

    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertDesigner
            design={created}
            onSaved={() => {}}
            onReload={async () => {}}
            alerts={{
              event: 'follow',
              liveId: null,
              adopt: async () => {},
              apply: async () => {},
              rules: await client.alertRules(),
              onRules: () => {},
              onRuleSaved: () => {},
              media: [],
            }}
          />
          <Toaster />
        </>,
      )
    })
    await flushTicks(60, () => !!host.querySelector('button'))
    const keyWarnings = errSpy.mock.calls.filter((args) =>
      args.some((a) => typeof a === 'string' && a.includes('unique "key" prop')),
    )
    expect(keyWarnings).toEqual([])
  })
})

describe('AlertDesigner D4: Send to stream with a variation open', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null

  beforeAll(() => {
    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (typeof globalThis.matchMedia !== 'function') {
      globalThis.matchMedia = (() => ({
        matches: false,
        media: '',
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof window.matchMedia
    }
  })

  beforeEach(() => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true, designs: BUILTINS })
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    localStorage.clear()
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    vi.restoreAllMocks()
  })

  async function mountWithVariation(
    eventKey: 'tip' | 'sub' | 'bits' | 'resub',
    condition: NonNullable<
      AlertDesign['content']['events']['tip']
    >['variations'][number]['condition'],
    variationName: string,
  ) {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const base = newAlertDesign('Variation test', baseLook()) as AlertDesign
    const evData = base.content.events[eventKey]!
    const defVar = evData.variations[0]!
    base.content.events[eventKey] = {
      variations: [
        {
          ...defVar,
          id: `${eventKey}-special`,
          name: variationName,
          condition,
          priority: 10,
        },
        defVar,
      ],
    }
    const created = (await client.createDesign(base)) as AlertDesign
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertDesigner
            design={created}
            onSaved={() => {}}
            onReload={async () => {}}
            alerts={{
              event: eventKey,
              liveId: null,
              adopt: async () => {},
              apply: async () => {},
              rules: await client.alertRules(),
              onRules: () => {},
              onRuleSaved: () => {},
              media: [],
            }}
          />
          <Toaster />
        </>,
      )
    })
    await flushTicks(60, () => !!button(host, 'Send to stream'))
    // Select the special variation tab/button if not already selected.
    const varBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes(variationName),
    )
    if (
      varBtn &&
      varBtn.getAttribute('aria-pressed') !== 'true' &&
      varBtn.getAttribute('aria-selected') !== 'true'
    ) {
      await act(async () => varBtn.click())
    }
    return { client, host }
  }

  it('D4: sends matching amount when a matchable variation (Amount >= 1,000) is open without typing Test amount', async () => {
    const { client, host } = await mountWithVariation(
      'tip',
      { type: 'amount_at_least', value: 1000, currency: null },
      'Big tip',
    )
    const sendSpy = vi.spyOn(client, 'testAlert')
    await flushTicks(20, () => button(host, 'Send to stream')?.disabled === false)
    await act(async () => button(host, 'Send to stream')!.click())
    await flushTicks(20, () => sendSpy.mock.calls.length > 0)

    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(sendSpy.mock.calls[0]![0]).toMatchObject({ kind: 'tip', amount: 1000 })
  })

  it('D4: tells the streamer plainly which look will play when the open variation condition cannot be met', async () => {
    const { client, host } = await mountWithVariation(
      'sub',
      { type: 'tier_at_least', tier: 2 },
      'Tier 2+ sub',
    )
    const sendSpy = vi.spyOn(client, 'testAlert')
    await flushTicks(20, () => button(host, 'Send to stream')?.disabled === false)

    // Plain notice naming the look that will actually play.
    const notice = host.querySelector('[data-testid="stream-test-mismatch"]')
    expect(notice?.textContent).toContain('Every sub')

    await act(async () => button(host, 'Send to stream')!.click())
    await flushTicks(20, () => sendSpy.mock.calls.length > 0)
    await flushTicks(20, () => document.body.textContent?.includes('plays') ?? false)
    const toastRegion = document.body.querySelector('[data-testid="toaster"], [role="status"], ol')
    expect(document.body.textContent).toMatch(/plays .*Every sub/i)
    void toastRegion
  })

  it('D4: preserves an explicitly entered Test amount and warns when it will play a different look', async () => {
    const { client, host } = await mountWithVariation(
      'tip',
      { type: 'amount_at_least', value: 1000, currency: null },
      'Big tip',
    )
    const amtInput = host.querySelector<HTMLInputElement>('input[aria-label="Test amount"]')!
    await act(async () => typeInto(amtInput, '500'))

    const notice = host.querySelector('[data-testid="stream-test-mismatch"]')
    expect(notice?.textContent).toContain('Every tip')

    const sendSpy = vi.spyOn(client, 'testAlert')
    await flushTicks(20, () => button(host, 'Send to stream')?.disabled === false)
    await act(async () => button(host, 'Send to stream')!.click())
    await flushTicks(20, () => sendSpy.mock.calls.length > 0)

    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(sendSpy.mock.calls[0]![0]).toMatchObject({ kind: 'tip', amount: 500 })
  })

  it('D4: treats Test amount 0 as invalid (not empty), shows a field error, and refuses to send', async () => {
    const { client, host } = await mountWithVariation(
      'tip',
      { type: 'amount_at_least', value: 1000, currency: null },
      'Big tip',
    )
    const amtInput = host.querySelector<HTMLInputElement>('input[aria-label="Test amount"]')!
    await act(async () => typeInto(amtInput, '0'))

    expect(amtInput.getAttribute('aria-invalid')).toBe('true')
    const err = host.querySelector('#test-amount-error')
    expect(err?.getAttribute('role')).toBe('alert')
    expect(err?.textContent).toMatch(/above 0/i)

    const sendSpy = vi.spyOn(client, 'testAlert')
    await flushTicks(20, () => button(host, 'Send to stream')?.disabled === false)
    await act(async () => button(host, 'Send to stream')!.click())
    await flushTicks(10)
    expect(sendSpy).not.toHaveBeenCalled()

    // Clearing back to empty restores auto-picking (null) and clears the error.
    await act(async () => typeInto(amtInput, ''))
    expect(amtInput.getAttribute('aria-invalid')).toBeNull()
    expect(host.querySelector('#test-amount-error')).toBeNull()
    await act(async () => button(host, 'Send to stream')!.click())
    await flushTicks(20, () => sendSpy.mock.calls.length > 0)
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(sendSpy.mock.calls[0]![0]).toMatchObject({ kind: 'tip', amount: 1000 })
  })

  it('D4: rejects unnormalisable bits (0.4) and resub (1) amounts with amountError and sends normalised whole bits on fallback', async () => {
    // 0.4 bits rounds to 0 -> "Enter a whole number, 1 or more."
    const { client: bitsClient, host: bitsHost } = await mountWithVariation(
      'bits',
      { type: 'amount_at_least', value: 500, currency: null },
      'Big cheer',
    )
    const bitsInput = bitsHost.querySelector<HTMLInputElement>('input[aria-label="Test amount"]')!
    await act(async () => typeInto(bitsInput, '0.4'))
    expect(bitsInput.getAttribute('aria-invalid')).toBe('true')
    expect(bitsHost.querySelector('#test-amount-error')?.textContent).toBe(
      'Enter a whole number, 1 or more.',
    )
    const bitsSendSpy = vi.spyOn(bitsClient, 'testAlert')
    await flushTicks(20, () => button(bitsHost, 'Send to stream')?.disabled === false)
    await act(async () => button(bitsHost, 'Send to stream')!.click())
    await flushTicks(10)
    expect(bitsSendSpy).not.toHaveBeenCalled()

    // 10.4 bits does not meet >= 500 (hits fallback path) and sends normalised 10, not 10.4.
    await act(async () => typeInto(bitsInput, '10.4'))
    expect(bitsHost.querySelector('#test-amount-error')).toBeNull()
    await act(async () => button(bitsHost, 'Send to stream')!.click())
    await flushTicks(20, () => bitsSendSpy.mock.calls.length > 0)
    expect(bitsSendSpy).toHaveBeenCalledTimes(1)
    expect(bitsSendSpy.mock.calls[0]![0]).toMatchObject({ kind: 'platform_gift', amount: 10 })

    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''

    // 1 month for resub -> "Enter 2 or more."
    const { client: resubClient, host: resubHost } = await mountWithVariation(
      'resub',
      { type: 'months_at_least', months: 6 },
      '6+ months',
    )
    const resubInput = resubHost.querySelector<HTMLInputElement>('input[aria-label="Test amount"]')!
    await act(async () => typeInto(resubInput, '1'))
    expect(resubInput.getAttribute('aria-invalid')).toBe('true')
    expect(resubHost.querySelector('#test-amount-error')?.textContent).toBe('Enter 2 or more.')
    const resubSendSpy = vi.spyOn(resubClient, 'testAlert')
    await flushTicks(20, () => button(resubHost, 'Send to stream')?.disabled === false)
    await act(async () => button(resubHost, 'Send to stream')!.click())
    await flushTicks(10)
    expect(resubSendSpy).not.toHaveBeenCalled()
  })

  it('D4: says "may play" instead of "will play" when matching looks share alerts by chance', async () => {
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    const base = newAlertDesign('Weighted chance', baseLook()) as AlertDesign
    const defVar = base.content.events.sub!.variations[0]!
    base.content.events.sub = {
      variations: [
        {
          ...defVar,
          id: 'sub-tier2',
          name: 'Tier 2+ sub',
          condition: { type: 'tier_at_least', tier: 2 },
          priority: 20,
        },
        {
          ...defVar,
          id: 'sub-chance-a',
          name: 'Chance A',
          condition: { type: 'platform_is', platform: 'twitch' },
          priority: 10,
          weight: 2,
        },
        {
          ...defVar,
          id: 'sub-chance-b',
          name: 'Chance B',
          condition: { type: 'platform_is', platform: 'twitch' },
          priority: 10,
          weight: 3,
        },
        defVar,
      ],
    }
    const created = (await client.createDesign(base)) as AlertDesign
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <AlertDesigner
            design={created}
            onSaved={() => {}}
            onReload={async () => {}}
            alerts={{
              event: 'sub',
              liveId: null,
              adopt: async () => {},
              apply: async () => {},
              rules: await client.alertRules(),
              onRules: () => {},
              onRuleSaved: () => {},
              media: [],
            }}
          />
          <Toaster />
        </>,
      )
    })
    await flushTicks(60, () => !!button(host, 'Send to stream'))
    await flushTicks(20, () => button(host, 'Send to stream')?.disabled === false)

    const notice = host.querySelector('[data-testid="stream-test-mismatch"]')
    expect(notice?.textContent).toContain('may play')
    expect(notice?.textContent).not.toContain('will play')
    expect(notice?.textContent).toContain('Chance A')

    const sendSpy = vi.spyOn(client, 'testAlert')
    await act(async () => button(host, 'Send to stream')!.click())
    await flushTicks(20, () => sendSpy.mock.calls.length > 0)
    await flushTicks(20, () => document.body.textContent?.includes('may play') ?? false)
    expect(document.body.textContent).toMatch(/may play .*Chance A/i)
  })
})

describe('AlertDesigner: mobile header and Follow alerts row', () => {
  let root: Root | null = null
  let engine: DemoEngine | null = null
  const origMatchMedia = window.matchMedia

  afterEach(async () => {
    window.matchMedia = origMatchMedia
    if (root) {
      await act(async () => root!.unmount())
      root = null
    }
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    localStorage.clear()
    useLive.setState({ conn: null, connectors: null, status: null, queue: null, resyncs: 0 })
    vi.restoreAllMocks()
  })

  it('shows compact title+badge, one short grey status line, 40px tools, Applied/Save/Apply swap and full-row clickable switch', async () => {
    window.matchMedia = ((q: string) => ({
      matches: q === '(max-width: 767px)',
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia

    engine = new DemoEngine({ autoplay: false, latencyMs: 0, setupDone: true, designs: BUILTINS })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const base = newAlertDesign('Mobile Test', baseLook()) as AlertDesign
    const liveDesign = (await client.createDesign(base)) as AlertDesign
    useLive.setState({
      conn: { mode: 'local', client, socket: () => null } as never,
      status: await client.status(),
      resyncs: 0,
    })

    const rules = await client.alertRules()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    const renderDesigner = async (liveId: string | null) => {
      await act(async () => {
        root!.render(
          <>
            <AlertDesigner
              design={liveDesign}
              onSaved={() => {}}
              onReload={async () => {}}
              alerts={{
                event: 'follow',
                liveId,
                adopt: async () => {},
                apply: async () => {},
                rules,
                onRules: () => {},
                onRuleSaved: () => {},
                media: [],
              }}
            />
            <Toaster />
          </>,
        )
      })
    }

    await renderDesigner(liveDesign.id)
    await flushTicks(60, () => !!host.querySelector('[data-testid="event-state"]'))

    expect(host.querySelector('h1')?.textContent).toBe('Alerts')
    expect(host.querySelector('[data-testid="event-state"]')?.textContent).toBe('On')
    expect(host.querySelector('[data-testid="live-note"]')?.textContent).toBe('Live · ')
    expect(host.querySelector('[data-testid="crumb"]')?.textContent).toBe('All platforms · Follow')
    expect(host.textContent).not.toContain('Live: your alerts use this design')

    const actions = host.querySelector<HTMLElement>('[data-testid="alerts-header-actions"]')!
    const undoBtn = actions.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')!
    const redoBtn = actions.querySelector<HTMLButtonElement>('button[aria-label="Redo"]')!
    expect(undoBtn.className).toContain('size-10')
    expect(redoBtn.className).toContain('size-10')
    expect(button(actions, 'Discard')).toBeDefined()
    expect(actions.querySelector('button[aria-label="Reset to default"]')).toBeNull()
    expect(button(actions, 'Save')).toBeUndefined()

    const appliedStatus = actions.querySelector('[data-testid="alerts-applied-status"]')!
    expect(appliedStatus.textContent).toContain('Applied')
    expect(appliedStatus.className).toContain('ml-auto')
    expect(appliedStatus.className).toContain('min-w-[92px]')
    expect(appliedStatus.className).not.toContain('border')

    // Toggling the Follow alerts row anywhere outside the switch toggles its state.
    const switchRow = host.querySelector<HTMLElement>('[data-testid="event-switch-row"]')!
    expect(switchRow.className).toContain('w-full')
    expect(switchRow.className).toContain('min-h-11')
    const switchBtn = switchRow.querySelector<HTMLButtonElement>('[role="switch"]')!
    const beforeChecked = switchBtn.getAttribute('aria-checked')
    await act(async () => {
      switchRow.click()
    })
    await flushTicks(20, () => switchBtn.getAttribute('aria-checked') !== beforeChecked)
    expect(switchBtn.getAttribute('aria-checked')).not.toBe(beforeChecked)

    // Making an edit swaps "Applied" for the primary Save button in place.
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    const look = tabs.find((t) => /Look/.test(t.textContent ?? ''))
    await act(async () => look?.click())
    const leftLayout = button(host, 'Image left')
    expect(leftLayout).not.toBeNull()
    await act(async () => leftLayout!.click())

    expect(actions.querySelector('[data-testid="alerts-applied-status"]')).toBeNull()
    const saveBtn = button(actions, 'Save')!
    expect(saveBtn).not.toBeNull()
    expect(saveBtn.disabled).toBe(false)
    expect(saveBtn.className).toContain('ml-auto')
    expect(saveBtn.className).toContain('min-w-[92px]')

    // Discarding restores clean Applied state.
    await act(async () => button(actions, 'Discard')!.click())
    expect(actions.querySelector('[data-testid="alerts-applied-status"]')).not.toBeNull()

    // Non-live saved design shows Apply without "Live · " prefix.
    await renderDesigner(null)
    expect(host.querySelector('[data-testid="live-note"]')).toBeNull()
    expect(host.querySelector('[data-testid="crumb"]')?.textContent).toBe('All platforms · Follow')
    expect(button(actions, 'Apply')).toBeDefined()
  })
})
