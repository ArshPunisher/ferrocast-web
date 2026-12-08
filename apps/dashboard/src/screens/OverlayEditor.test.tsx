import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient, type Media, type Overlay, type SceneDesign } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster, currentToasts, dismissToast } from '@ferrocast/ui'
import { SceneDesigner } from '../components/design/LayoutDesigners'
import { useLive } from '../lib/store'
import { OverlayEditor } from './OverlayEditor'

let root: Root | null = null
let engine: DemoEngine | null = null

async function flushTicks(turns = 30, until?: () => boolean): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    if (until?.()) return
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
  }
}

async function mountEditor(id: string, client: FerroClient) {
  useLive.setState({ conn: { client } as never })
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => {
    root!.render(
      <>
        <OverlayEditor id={id} />
        <Toaster />
      </>,
    )
  })
  await flushTicks(40, () => !!host.querySelector('[data-testid="overlay-status-bar"]'))
  const bar = host.querySelector('[data-testid="overlay-status-bar"]')
  if (!bar) throw new Error('OverlayEditor did not finish loading')
  return host
}

function findButton(rootEl: HTMLElement, label: string | RegExp): HTMLButtonElement {
  const btns = [...rootEl.querySelectorAll<HTMLButtonElement>('button')]
  const hit = btns.find((b) => {
    const aria = b.getAttribute('aria-label') ?? ''
    const text = b.textContent?.trim() ?? ''
    return typeof label === 'string'
      ? aria === label || text === label
      : label.test(aria) || label.test(text)
  })
  if (!hit) throw new Error(`Missing button matching ${String(label)}`)
  return hit
}

function maybeButton(rootEl: HTMLElement, text: string): HTMLButtonElement | undefined {
  return [...rootEl.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text,
  )
}

function layerCount(rootEl: HTMLElement): number {
  const section = rootEl.querySelector('section[aria-label="Layers"]')
  if (!section) throw new Error('Missing Layers section')
  return section.querySelectorAll('ul > li').length
}

describe('OverlayEditor save preserves undo stack (Extra bug #9)', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    HTMLElement.prototype.setPointerCapture = vi.fn()
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    engine?.dispose()
    engine = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null, connectors: null, links: null, labels: null })
    currentToasts().forEach((t) => dismissToast(t.id))
  })

  it('keeps Undo/Redo working after Save and clears Unsaved state despite server metadata updates', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const base = list.find((o) => !o.design?.branded) ?? list[0]
    if (!base) throw new Error('No overlay in demo seed')

    const initialOverlay: Overlay = {
      ...base,
      updated_at: 1000,
      design: { id: 'molten', scene: 'main', follows: true, branded: false },
    }
    let currentServer: Overlay = initialOverlay
    vi.spyOn(client, 'overlay').mockImplementation(async (id) => {
      if (id === initialOverlay.id) return structuredClone(currentServer)
      return structuredClone(list.find((o) => o.id === id) ?? initialOverlay)
    })
    const saveSpy = vi.spyOn(client, 'saveOverlay').mockImplementation(async (o) => {
      currentServer = {
        ...structuredClone(o),
        updated_at: 99999,
        design: o.design ? { ...o.design, follows: false } : null,
      }
      return structuredClone(currentServer)
    })

    const host = await mountEditor(initialOverlay.id, client)
    const startCount = layerCount(host)
    const canvasSurface = host.querySelector<HTMLElement>('[data-canvas-surface]')
    if (!canvasSurface) throw new Error('Missing canvas surface')

    expect(findButton(host, 'Undo').disabled).toBe(true)
    expect(maybeButton(host, 'Save')).toBeUndefined()

    // Edit 1: select a canvas layer and duplicate it (Stage replaces old canvas add toolbar with AddPanel slot).
    const firstLayer = canvasSurface.querySelector<HTMLElement>('[role="button"]')
    if (!firstLayer) throw new Error('Missing canvas layer button')
    await act(async () => {
      firstLayer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      findButton(host, 'Duplicate').click()
    })
    expect(layerCount(host)).toBe(startCount + 1)
    expect(findButton(host, 'Undo').disabled).toBe(false)
    expect(maybeButton(host, 'Save')).toBeTruthy()

    // Edit 2: duplicate the newly selected layer copy cleanly.
    await act(async () => {
      findButton(host, 'Duplicate').click()
    })
    expect(layerCount(host)).toBe(startCount + 2)

    // Save: server returns new updated_at and follows: false.
    await act(async () => {
      findButton(host, 'Save').click()
    })
    await flushTicks(20, () => saveSpy.mock.calls.length === 1 && !maybeButton(host, 'Save'))
    expect(saveSpy).toHaveBeenCalledTimes(1)

    // After Save: clean state (`Save` hidden), and Undo remains enabled!
    expect(maybeButton(host, 'Save')).toBeUndefined()
    expect(host.querySelector('[data-testid="overlay-status-bar"]')?.textContent).toContain('Saved')
    expect(findButton(host, 'Undo').disabled).toBe(false)

    // Undo step 1: restores intermediate layout and marks Unsaved again against saved layout.
    await act(async () => {
      findButton(host, 'Undo').click()
    })
    expect(layerCount(host)).toBe(startCount + 1)
    expect(maybeButton(host, 'Save')).toBeTruthy()
    expect(findButton(host, 'Redo').disabled).toBe(false)

    // Undo step 2: restores original layout.
    await act(async () => {
      findButton(host, 'Undo').click()
    })
    expect(layerCount(host)).toBe(startCount)

    // Redo back twice: returns cleanly to the saved layout (`Saved` bar, `Save` hidden).
    await act(async () => {
      findButton(host, 'Redo').click()
      findButton(host, 'Redo').click()
    })
    expect(layerCount(host)).toBe(startCount + 2)
    expect(maybeButton(host, 'Save')).toBeUndefined()
  })

  it('clears Unsaved state after Save when server reorders widget keys and omits default fields, while keeping Undo', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const base = list.find((o) => !o.design?.branded) ?? list[0]
    if (!base) throw new Error('No overlay in demo seed')

    const initialOverlay: Overlay = {
      ...base,
      updated_at: 1000,
      design: { id: 'molten', scene: 'main', follows: true, branded: false },
      widgets: [
        {
          id: 'l-locked',
          kind: 'layer',
          x: 40,
          y: 40,
          w: 400,
          h: 100,
          locked: true,
          hidden: true,
          rotation: 0,
          opacity: 1,
          config: { type: 'text', text: 'Alpha' },
        },
      ],
    }

    const rustNormalizeWidget = (w: Overlay['widgets'][number]) => {
      const cfgEntries = Object.entries(w.config as unknown as Record<string, unknown>).sort(
        ([a], [b]) => a.localeCompare(b),
      )
      const out: Record<string, unknown> = {
        config: Object.fromEntries(cfgEntries),
        h: w.h,
        id: w.id,
        kind: w.kind,
        w: w.w,
        x: w.x,
        y: w.y,
      }
      if (w.locked) out.locked = true
      if (w.hidden) out.hidden = true
      if (w.rotation && w.rotation !== 0) out.rotation = w.rotation
      if (w.opacity !== undefined && w.opacity !== 1) out.opacity = w.opacity
      return out as unknown as Overlay['widgets'][number]
    }

    let currentServer: Overlay = initialOverlay
    vi.spyOn(client, 'overlay').mockImplementation(async () => structuredClone(currentServer))
    const saveSpy = vi.spyOn(client, 'saveOverlay').mockImplementation(async (o) => {
      currentServer = {
        ...structuredClone(o),
        updated_at: 99999,
        design: o.design ? { ...o.design, follows: false } : null,
        widgets: o.widgets.map(rustNormalizeWidget),
      }
      return structuredClone(currentServer)
    })

    const host = await mountEditor(initialOverlay.id, client)

    // Unlock and unhide the layer (writes explicit locked: false / hidden: false) and duplicate (writes locked: false).
    await act(async () => {
      findButton(host, 'Unlock Text: Alpha').click()
    })
    await act(async () => {
      findButton(host, 'Show Text: Alpha').click()
    })
    const textLayerBtn = host.querySelector<HTMLElement>(
      '[role="button"][aria-label^="Text: Alpha"]',
    )!
    await act(async () => {
      textLayerBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      findButton(host, 'Duplicate').click()
    })
    expect(maybeButton(host, 'Save')).toBeTruthy()

    // Save: server returns reordered widget keys and omits locked: false / hidden: false / rotation: 0 / opacity: 1.
    await act(async () => {
      findButton(host, 'Save').click()
    })
    await flushTicks(20, () => saveSpy.mock.calls.length === 1 && !maybeButton(host, 'Save'))
    expect(saveSpy).toHaveBeenCalledTimes(1)
    expect(maybeButton(host, 'Save')).toBeUndefined()
    expect(host.querySelector('[data-testid="overlay-status-bar"]')?.textContent).toContain('Saved')
    expect(findButton(host, 'Undo').disabled).toBe(false)

    // Undo makes layout dirty again; Redo restores the exact saved layout and clears Unsaved.
    await act(async () => {
      findButton(host, 'Undo').click()
    })
    expect(maybeButton(host, 'Save')).toBeTruthy()
    await act(async () => {
      findButton(host, 'Redo').click()
    })
    expect(maybeButton(host, 'Save')).toBeUndefined()
  })

  it('keeps Unsaved state if an edit happens while Save is in flight', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const base = list[0]!

    let resolveSave!: (o: Overlay) => void
    vi.spyOn(client, 'saveOverlay').mockImplementation(
      () =>
        new Promise<Overlay>((resolve) => {
          resolveSave = resolve
        }),
    )

    const host = await mountEditor(base.id, client)
    const firstLayer = host.querySelector<HTMLElement>('[data-canvas-surface] [role="button"]')!
    await act(async () => {
      firstLayer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      findButton(host, 'Duplicate').click()
    })
    const startCount = layerCount(host)

    await act(async () => {
      findButton(host, 'Save').click()
    })

    // Edit again while Save is still in flight.
    await act(async () => {
      findButton(host, 'Duplicate').click()
    })
    expect(layerCount(host)).toBe(startCount + 1)

    await act(async () => {
      resolveSave({
        ...base,
        widgets: base.widgets,
        updated_at: 99999,
      })
    })
    await flushTicks(10)
    expect(maybeButton(host, 'Save')).toBeTruthy()
  })

  it('Discard reverts changes and resets undo; switching overlay id loads the new overlay cleanly', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const first = list[0]
    const second = list[1]
    if (!first || !second) throw new Error('Need at least two overlays in demo seed')

    const host = await mountEditor(first.id, client)
    const startCount = layerCount(host)
    const firstLayer = host.querySelector<HTMLElement>('[data-canvas-surface] [role="button"]')!

    await act(async () => {
      firstLayer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      findButton(host, 'Duplicate').click()
    })
    expect(layerCount(host)).toBe(startCount + 1)
    expect(findButton(host, 'Undo').disabled).toBe(false)

    await act(async () => {
      findButton(host, 'Discard').click()
    })
    expect(layerCount(host)).toBe(startCount)
    expect(maybeButton(host, 'Save')).toBeUndefined()
    expect(findButton(host, 'Undo').disabled).toBe(true)

    // Make an edit, then switch to the second overlay id: history must reset to the second overlay.
    const nextLayer = host.querySelector<HTMLElement>('[data-canvas-surface] [role="button"]')!
    await act(async () => {
      nextLayer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      findButton(host, 'Duplicate').click()
    })
    expect(findButton(host, 'Undo').disabled).toBe(false)

    await act(async () => {
      root!.render(
        <>
          <OverlayEditor id={second.id} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40, () => host.querySelector('h1')?.textContent?.trim() === second.name)
    expect(host.querySelector('h1')?.textContent?.trim()).toBe(second.name)
    expect(findButton(host, 'Undo').disabled).toBe(true)
    expect(maybeButton(host, 'Save')).toBeUndefined()
  })

  it('shows skeleton instead of stale overlay while switching IDs and clears selection across shared widget IDs', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const base = list[0]!

    const ovA: Overlay = {
      ...base,
      id: 'ov-a',
      name: 'First Overlay',
      widgets: [
        {
          id: 'w-shared',
          kind: 'goal',
          x: 40,
          y: 40,
          w: 440,
          h: 112,
          config: { goal_id: 'g1', theme: 'molten' },
        },
      ],
    }
    const ovB: Overlay = {
      ...base,
      id: 'ov-b',
      name: 'Second Overlay',
      widgets: [
        {
          id: 'w-shared',
          kind: 'goal',
          x: 120,
          y: 120,
          w: 440,
          h: 112,
          config: { goal_id: 'g1', theme: 'molten' },
        },
      ],
    }

    let resolveB!: (o: Overlay) => void
    vi.spyOn(client, 'overlay').mockImplementation(async (id) => {
      if (id === 'ov-a') return structuredClone(ovA)
      if (id === 'ov-b') {
        return new Promise<Overlay>((resolve) => {
          resolveB = resolve
        })
      }
      throw new Error(`Unexpected overlay ${id}`)
    })

    const host = await mountEditor('ov-a', client)
    expect(host.querySelector('h1')?.textContent?.trim()).toBe('First Overlay')

    // Select the shared-ID widget in ov-a.
    const widgetA = host.querySelector<HTMLElement>('[role="button"][aria-label^="Goal widget"]')!
    await act(async () => {
      widgetA.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    expect(widgetA.getAttribute('aria-pressed')).toBe('true')

    // Switch to ov-b while its fetch is still pending: ov-a must NOT stay visible/editable.
    await act(async () => {
      root!.render(
        <>
          <OverlayEditor id="ov-b" />
          <Toaster />
        </>,
      )
    })
    expect(host.querySelector('h1')).toBeNull()
    expect(host.querySelector('[data-testid="overlay-status-bar"]')).toBeNull()

    // Resolve ov-b: Second Overlay mounts cleanly without leaking selection from ov-a.
    await act(async () => {
      resolveB(structuredClone(ovB))
    })
    await flushTicks(20, () => host.querySelector('h1')?.textContent?.trim() === 'Second Overlay')
    expect(host.querySelector('h1')?.textContent?.trim()).toBe('Second Overlay')
    const widgetB = host.querySelector<HTMLElement>('[role="button"][aria-label^="Goal widget"]')!
    expect(widgetB.getAttribute('aria-pressed')).toBe('false')
    expect(findButton(host, 'Undo').disabled).toBe(true)
  })

  it('leaves --fc-toast-offset unset when StageTopBar sits at the top of the workspace', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const base = list[0]!

    const host = await mountEditor(base.id, client)
    const statusBar = host.querySelector<HTMLElement>('[data-testid="overlay-status-bar"]')!
    expect(statusBar).toBeTruthy()
    expect(document.documentElement.style.getPropertyValue('--fc-toast-offset')).toBe('')

    await act(async () => root?.unmount())
    root = null
    expect(document.documentElement.style.getPropertyValue('--fc-toast-offset')).toBe('')
  })

  it('updates stale useLive.links when fresh /api/v1/links resolves on mount', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const base: Overlay = {
      ...list[0]!,
      widgets: [
        {
          id: 'w-soc',
          kind: 'layer',
          x: 40,
          y: 900,
          w: 600,
          h: 60,
          config: { type: 'text', text: '{socials}', color: '#ffffff' },
        },
      ],
    }
    vi.spyOn(client, 'overlay').mockResolvedValue(structuredClone(base))
    await client.saveLinks({ twitch: 'twitch.tv/freshmount', custom: [] })

    // Pre-populate stale links in store before OverlayEditor mounts.
    useLive.setState({
      links: {
        twitch: 'twitch.tv/staleprev',
        youtube: null,
        kick: null,
        facebook: null,
        discord: null,
        instagram: null,
        x: null,
        tiktok: null,
        website: null,
        custom: [],
        socials: ['twitch.tv/staleprev'],
        channel_name: 'Stale',
        next_stream: null,
        next_stream_at: null,
      },
    })

    const host = await mountEditor(base.id, client)
    await flushTicks(20, () => useLive.getState().links?.twitch === 'twitch.tv/freshmount')
    expect(useLive.getState().links?.twitch).toBe('twitch.tv/freshmount')
    const shadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadow?.textContent).toContain('twitch.tv/freshmount')
  })

  it('plays real shadow-DOM alert when Test is clicked with Preview off and does not replay on toggle', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const base = list.find((o) => o.widgets.some((w) => w.kind === 'alerts')) ?? list[0]!

    const host = await mountEditor(base.id, client)
    const previewToggle = findButton(host, 'Preview')
    expect(previewToggle.getAttribute('aria-label')).toBe('Preview')
    expect(previewToggle.getAttribute('aria-pressed')).toBe('true')
    await act(async () => previewToggle.click())
    expect(previewToggle.getAttribute('aria-pressed')).toBe('false')
    expect(host.querySelector('[data-overlay-preview]')).toBeNull()

    await act(async () => findButton(host, 'Test').click())
    await flushTicks(20, () => !!host.querySelector('[data-overlay-preview] > div')?.shadowRoot)

    const shadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadow).toBeTruthy()
    expect(shadow!.querySelectorAll('.fc-alert-host')).toHaveLength(1)
    const alertHost = shadow!.querySelector('.fc-alert-host')
    expect(alertHost?.shadowRoot?.querySelector('.al, .fa')).toBeTruthy()

    // Toggling Preview off clears testAlert so toggling it back on does not replay the alert
    expect(previewToggle.getAttribute('aria-pressed')).toBe('true')
    await act(async () => previewToggle.click())
    expect(previewToggle.getAttribute('aria-pressed')).toBe('false')
    expect(host.querySelector('[data-overlay-preview]')).toBeNull()
    await act(async () => previewToggle.click())
    expect(previewToggle.getAttribute('aria-pressed')).toBe('true')
    await flushTicks(10)
    const remountShadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(remountShadow).toBeTruthy()
    expect(remountShadow!.querySelector('.fc-ov')).toBeTruthy()
    expect(remountShadow!.querySelector('.fc-alert-host')).toBeNull()
  })

  it('draws sample chat, events and counter numbers on the Stage when nothing is live yet', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    // A fresh install: no chat, no events, no connected platform (no totals).
    client.channelTotals = vi.fn().mockResolvedValue({ totals: {} })
    const list = await client.overlays()
    const base = list[0]!
    const widget = (id: string, kind: string, config: Record<string, unknown>, y: number) =>
      ({ id, kind, x: 20, y, w: 600, h: 200, config }) as unknown as Overlay['widgets'][number]
    const saved = await client.saveOverlay({
      ...base,
      widgets: [
        widget('w-chat', 'chat', {}, 20),
        widget('w-events', 'events', {}, 240),
        widget('w-counter', 'counter', { theme: 'molten' }, 460),
      ],
    })
    const host = await mountEditor(saved.id, client)
    await flushTicks(
      30,
      () =>
        !!host
          .querySelector('[data-overlay-preview] > div')
          ?.shadowRoot?.querySelector('.fc-w-chat'),
    )
    const shadow = host.querySelector('[data-overlay-preview] > div')!.shadowRoot!
    expect(shadow.querySelectorAll('.fc-w-chat .fc-chat-list > *').length).toBeGreaterThan(0)
    expect(
      shadow.querySelectorAll('.fc-w-events li, .fc-w-events [class*="row"]').length,
    ).toBeGreaterThan(0)
    const counterValue = shadow.querySelector('.fc-counter-value')
    expect(counterValue).not.toBeNull()
    expect(counterValue!.textContent).toMatch(/\d/)
  })

  it('disables Discard while Save is in flight and ignores stale save rejection after switching overlay', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const ovA = list[0]!
    const ovB = list[1] ?? { ...ovA, id: 'ov-b-switch', name: 'Other Scene' }

    let rejectSave!: (err: Error) => void
    vi.spyOn(client, 'overlay').mockImplementation(async (reqId: string) =>
      structuredClone(reqId === ovB.id ? ovB : ovA),
    )
    vi.spyOn(client, 'saveOverlay').mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectSave = reject
        }),
    )

    const host = await mountEditor(ovA.id, client)
    const widget = host.querySelector<HTMLElement>('[role="button"][aria-pressed]')!
    await act(async () => {
      widget.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })

    const statusBar = host.querySelector<HTMLElement>('[data-testid="overlay-status-bar"]')!
    expect(statusBar.textContent).toContain('Unsaved')
    await act(async () => findButton(statusBar, 'Save').click())

    const discardBtn = maybeButton(statusBar, 'Discard')
    expect(discardBtn?.disabled).toBe(true)

    // Switch overlay while ovA's PUT is still pending, then reject ovA's request
    await act(async () => {
      root!.render(
        <>
          <OverlayEditor id={ovB.id} />
          <Toaster />
        </>,
      )
    })
    await flushTicks(20, () => host.querySelector('h1')?.textContent?.trim() === ovB.name)

    await act(async () => {
      rejectSave(new Error('Stale network failure'))
    })
    await flushTicks(10)

    const barB = host.querySelector<HTMLElement>('[data-testid="overlay-status-bar"]')!
    expect(barB.querySelector('[role="alert"]')).toBeNull()
    expect(barB.textContent).toContain('Saved')
  })

  it('offers a Back to overlays link beside the error when the overlay cannot load (R4-3)', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    useLive.setState({ conn: { client } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<OverlayEditor id="does-not-exist" />)
    })
    await flushTicks(40, () => !!host.querySelector('[role="alert"]'))
    expect(host.querySelector('[role="alert"]')).not.toBeNull()
    const back = [...host.querySelectorAll<HTMLAnchorElement>('a[href]')].find(
      (a) => a.textContent?.trim() === 'Back to overlays',
    )
    expect(back?.getAttribute('href')).toBe('#/overlays')
  })

  it('ignores an upload from overlay A that resolves after switching to overlay B', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await client.overlays()
    const base = list[0]!

    const ovA: Overlay = {
      ...base,
      id: 'ov-upload-a',
      name: 'Upload Overlay A',
      design: null,
      widgets: [
        {
          id: 'l-shared-vid',
          kind: 'layer',
          x: 40,
          y: 40,
          w: 640,
          h: 360,
          config: { type: 'video', media: 'vid-a-orig' },
        },
      ],
    }
    const ovB: Overlay = {
      ...base,
      id: 'ov-upload-b',
      name: 'Upload Overlay B',
      design: null,
      widgets: [
        {
          id: 'l-shared-vid',
          kind: 'layer',
          x: 80,
          y: 80,
          w: 640,
          h: 360,
          config: { type: 'video', media: 'vid-b-orig' },
        },
      ],
    }

    vi.spyOn(client, 'overlay').mockImplementation(async (oid) => {
      if (oid === 'ov-upload-a') return structuredClone(ovA)
      if (oid === 'ov-upload-b') return structuredClone(ovB)
      throw new Error(`Unexpected overlay ${oid}`)
    })
    vi.spyOn(client, 'media').mockResolvedValue([
      { id: 'vid-a-orig', kind: 'video', name: 'a-orig.webm', bytes: 100, url: '/m/a' },
      { id: 'vid-b-orig', kind: 'video', name: 'b-orig.webm', bytes: 100, url: '/m/b' },
    ])

    let resolveUpload!: (m: Media) => void
    const uploadSpy = vi.spyOn(client, 'upload').mockImplementation(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )

    const host = await mountEditor('ov-upload-a', client)
    expect(host.querySelector('h1')?.textContent?.trim()).toBe('Upload Overlay A')

    const vidBoxA = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    await act(async () => {
      vidBoxA.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const inspectorA = host.querySelector('aside[aria-label="Inspector"]')!
    const videoLabelA = [...inspectorA.querySelectorAll('label')].find(
      (l) => l.textContent?.trim() === 'Video',
    )!
    const videoSelectA = document.getElementById(
      videoLabelA.getAttribute('for')!,
    ) as HTMLSelectElement
    const fileInputA = videoSelectA.parentElement!.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    const file = new File(['video'], 'a-new.webm', { type: 'video/webm' })
    Object.defineProperty(fileInputA, 'files', { value: [file], configurable: true })

    await act(async () => {
      fileInputA.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(uploadSpy).toHaveBeenCalledTimes(1)

    // Switch to overlay B (same widget id "l-shared-vid") before upload finishes.
    await act(async () => {
      root!.render(
        <>
          <OverlayEditor id="ov-upload-b" />
          <Toaster />
        </>,
      )
    })
    await flushTicks(40, () => host.querySelector('h1')?.textContent?.trim() === 'Upload Overlay B')
    expect(host.querySelector('h1')?.textContent?.trim()).toBe('Upload Overlay B')

    const vidBoxB = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    await act(async () => {
      vidBoxB.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    const getBVideoValue = () => {
      const insp = host.querySelector('aside[aria-label="Inspector"]')!
      const lbl = [...insp.querySelectorAll('label')].find(
        (l) => l.textContent?.trim() === 'Video',
      )!
      return (document.getElementById(lbl.getAttribute('for')!) as HTMLSelectElement).value
    }
    expect(getBVideoValue()).toBe('vid-b-orig')

    // Resolving the upload started in A must NOT alter B's video layer or dirty/undo state.
    await act(async () => {
      resolveUpload({
        id: 'vid-from-a',
        kind: 'video',
        name: 'a-new.webm',
        bytes: 5,
        url: '/m/from-a',
      })
    })
    await flushTicks(10)

    expect(getBVideoValue()).toBe('vid-b-orig')
    expect(maybeButton(host, 'Save')).toBeUndefined()
    expect(findButton(host, 'Undo').disabled).toBe(true)
    const statusBar = host.querySelector('[data-testid="overlay-status-bar"]')
    expect(statusBar?.textContent).toContain('Saved')
  })

  it('does not mount http engine URLs on first paint in Demo mode while OverlayEditor or SceneDesigner media list is loading', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const clientA = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    const list = await clientA.overlays()
    const base = list[0]!

    const ovWithImage: Overlay = {
      ...base,
      id: 'ov-demo-img',
      name: 'Demo Picture Overlay',
      design: null,
      widgets: [
        {
          id: 'l-pic',
          kind: 'layer',
          x: 40,
          y: 40,
          w: 320,
          h: 180,
          config: { type: 'image', media: 'mdemo1' },
        },
      ],
    }
    vi.spyOn(clientA, 'overlay').mockResolvedValue(structuredClone(ovWithImage))
    let resolveMediaA!: (m: Media[]) => void
    const mediaSpyA = vi.spyOn(clientA, 'media').mockImplementation(
      () =>
        new Promise<Media[]>((resolve) => {
          resolveMediaA = resolve
        }),
    )

    const host = await mountEditor('ov-demo-img', clientA)
    expect(mediaSpyA).toHaveBeenCalledTimes(1)
    const shadowA = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadowA).toBeTruthy()
    // While Demo media list is still pending, no failing http://127.0.0.1:47820/... <img> is mounted.
    expect(shadowA!.querySelectorAll('img')).toHaveLength(0)

    await act(async () => {
      resolveMediaA([
        { id: 'mdemo1', kind: 'image', name: 'pic.png', bytes: 10, url: 'blob:demo/pic1' },
      ])
    })
    await flushTicks(
      20,
      () => shadowA!.querySelector('img')?.getAttribute('src') === 'blob:demo/pic1',
    )
    expect(shadowA!.querySelector('img')?.getAttribute('src')).toBe('blob:demo/pic1')

    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''

    // SceneDesigner renders LayoutEditor on its very first frame while media.data is still null.
    const clientB = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    let resolveMediaB!: (m: Media[]) => void
    const mediaSpyB = vi.spyOn(clientB, 'media').mockImplementation(
      () =>
        new Promise<Media[]>((resolve) => {
          resolveMediaB = resolve
        }),
    )
    const sceneDesign: SceneDesign = {
      schema: 1,
      id: 'sc-demo-img',
      name: 'Demo Scene',
      description: '',
      tags: { style: 'minimal', motion: 'still' },
      pro: false,
      built_in: false,
      branded: false,
      origin: { type: 'scratch', from: null },
      created_at: 0,
      updated_at: 0,
      kind: 'scene',
      content: {
        key: 'in_game',
        name: 'In game',
        width: 1920,
        height: 1080,
        background: null,
        layers: [
          {
            id: 'l-pic',
            kind: 'layer',
            x: 40,
            y: 40,
            w: 320,
            h: 180,
            config: { type: 'image', media: 'mdemo1' },
          },
        ],
      },
    }
    useLive.setState({ conn: { client: clientB } as never })
    const hostB = document.body.appendChild(document.createElement('div'))
    root = createRoot(hostB)
    await act(async () => {
      root!.render(
        <SceneDesigner
          design={sceneDesign}
          onSaved={vi.fn()}
          onReload={vi.fn(async () => undefined)}
        />,
      )
    })
    await flushTicks(5)
    expect(mediaSpyB).toHaveBeenCalledTimes(1)
    const shadowB = hostB.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadowB).toBeTruthy()
    expect(shadowB!.querySelectorAll('img')).toHaveLength(0)

    await act(async () => {
      resolveMediaB([
        { id: 'mdemo1', kind: 'image', name: 'pic.png', bytes: 10, url: 'blob:demo/pic2' },
      ])
    })
    await flushTicks(
      20,
      () => shadowB!.querySelector('img')?.getAttribute('src') === 'blob:demo/pic2',
    )
    expect(shadowB!.querySelector('img')?.getAttribute('src')).toBe('blob:demo/pic2')
  })
})
