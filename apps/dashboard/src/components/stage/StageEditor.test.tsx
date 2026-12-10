import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  FerroClient,
  validateDesign,
  validateWidgetStyle,
  type Overlay,
  type OverlayState,
  type RenderedAlert,
  type ThemeDesign,
  type Widget,
  type WidgetDesign,
} from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { DEFAULT_ALERT, DEFAULT_ALERT_ID } from '@ferrocast/designs/default-alert'
import { WIDGET_THEME_STYLE_OPTIONS } from '@ferrocast/designs/widget-themes'
import { Toaster, currentToasts, dismissToast, resetPreviewOverlayRegistry } from '@ferrocast/ui'
import { useHistory } from '../../lib/history'
import { useLive } from '../../lib/store'
import { OverlayEditor } from '../../screens/OverlayEditor'
import { StageEditor } from './StageEditor'

const previewFrames: Array<{ key: number; alert: RenderedAlert }> = []

vi.mock('../AlertStage', () => ({
  OverlayPreview: ({
    testAlert,
    motionPreview,
  }: {
    testAlert?: { key: number; alert: RenderedAlert } | null
    motionPreview?: { id: string; seq: number } | null
  }) => {
    if (testAlert && !previewFrames.some((f) => f.key === testAlert.key)) {
      previewFrames.push(testAlert)
    }
    return (
      <div
        data-overlay-preview
        data-test-alert-key={testAlert?.key ?? ''}
        data-test-alert-title={testAlert?.alert.title ?? ''}
        data-motion-preview-id={motionPreview?.id ?? ''}
        data-motion-preview-seq={motionPreview?.seq ?? ''}
      />
    )
  },
}))

let root: Root | null = null
const originalInnerWidth = window.innerWidth
const originalMatchMedia = window.matchMedia
const originalResizeObserver = globalThis.ResizeObserver

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  window.matchMedia = ((query: string) => {
    const compact = width < 1024
    const matches = query.includes('max-width: 1023px')
      ? compact
      : query.includes('min-width: 1024px')
        ? !compact
        : query.includes('min-width: 640px')
          ? width >= 640
          : query.includes('max-width: 639px')
            ? width < 640
            : false
    return {
      matches,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    }
  }) as typeof window.matchMedia
}

function makeOverlay(widgets?: Widget[]): Overlay {
  const defaultWidgets: Widget[] = [
    {
      id: 'w-alerts',
      kind: 'alerts',
      x: 660,
      y: 120,
      w: 600,
      h: 220,
      config: { theme: 'molten', rule_ids: null },
    },
    {
      id: 'l-title',
      kind: 'layer',
      x: 200,
      y: 120,
      w: 320,
      h: 80,
      config: { type: 'text', text: 'Live Now', color: '#ffffff' },
    },
  ]
  return {
    id: 'ov-stage-test',
    name: 'Main Stream',
    width: 1920,
    height: 1080,
    url: 'http://127.0.0.1:4100/overlay/ov-stage-test',
    updated_at: 1000,
    design: null,
    widgets: widgets ?? defaultWidgets,
  }
}

const sampleState: OverlayState = {
  goals: [],
  labels: {},
  viewers: {},
  events: [],
  chat: [],
  poll: null,
  giveaway: null,
  credits: null,
  chat_highlight: null,
  links: null,
}

async function flush(turns = 12): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await act(async () => {
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
  }
}

function findButton(rootEl: HTMLElement, matcher: string | RegExp): HTMLButtonElement {
  const btns = [...rootEl.querySelectorAll<HTMLButtonElement>('button')]
  const hit = btns.find((b) => {
    const aria = b.getAttribute('aria-label') ?? ''
    const txt = b.textContent?.trim() ?? ''
    return typeof matcher === 'string'
      ? aria === matcher || txt === matcher
      : matcher.test(aria) || matcher.test(txt)
  })
  if (!hit) throw new Error(`Missing button matching ${String(matcher)}`)
  return hit
}

function findMenuItem(menu: HTMLElement, matcher: string | RegExp): HTMLButtonElement {
  const items = [...menu.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]')]
  const hit = items.find((b) => {
    const label = b.querySelector('span')?.textContent?.trim() ?? ''
    const txt = b.textContent?.trim() ?? ''
    return typeof matcher === 'string'
      ? label === matcher || txt === matcher
      : matcher.test(label) || matcher.test(txt)
  })
  if (!hit) throw new Error(`Missing menu item matching ${String(matcher)}`)
  return hit
}

async function pickMenuOption(
  trigger: HTMLButtonElement,
  menuLabel: string,
  matcher: string | RegExp,
): Promise<void> {
  await act(async () => trigger.click())
  const menu = document.body.querySelector<HTMLElement>(`[role="menu"][aria-label="${menuLabel}"]`)
  if (!menu) throw new Error(`Missing open menu ${menuLabel}`)
  const hit = findMenuItem(menu, matcher)
  await act(async () => hit.click())
}

function renderStageHarness({
  initialOverlay = makeOverlay(),
  clientOverrides = {},
  brandLocked = false,
}: {
  initialOverlay?: Overlay
  clientOverrides?: Partial<FerroClient>
  brandLocked?: boolean
} = {}) {
  const client = {
    alertRules: vi.fn().mockResolvedValue([]),
    test: vi.fn().mockResolvedValue({ ok: true, event_id: 'ev-1' }),
    queueClear: vi.fn().mockResolvedValue({
      paused: false,
      muted: false,
      playing: null,
      waiting: [],
    }),
    ...clientOverrides,
  } as unknown as FerroClient

  useLive.setState({
    conn: { client } as never,
    queue: {
      paused: false,
      muted: false,
      playing: null,
      waiting: [
        {
          priority: 0,
          enqueued_at: 1,
          alert: {
            alert_id: 'a1',
            event_id: 'ev-a1',
            rule_id: 'r1',
            variation_id: 'v1',
            kind: 'follow',
            platform: 'twitch',
            title: 'Queued follow',
            body: '',
            image: null,
            sound: null,
            volume: 80,
            duration_ms: 4000,
            layout: 'below',
            css: '',
            tts_text: null,
            tts_audio: null,
            test: true,
            anim: {
              in: 'fade',
              out: 'fade',
              text: 'none',
              in_ms: 300,
              out_ms: 300,
              text_delay_ms: 0,
            },
          } satisfies RenderedAlert,
        },
      ],
    },
  })

  let latest = initialOverlay

  function Harness() {
    const [ov, setOv] = useState(initialOverlay)
    return (
      <>
        <StageEditor
          overlay={ov}
          dirty={false}
          saving={false}
          saveError={null}
          canUndo={false}
          canRedo={false}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onSave={vi.fn()}
          onDiscard={vi.fn()}
          onWidgets={(widgets) => {
            latest = { ...latest, widgets }
            setOv((prev) => ({ ...prev, widgets }))
          }}
          brandLocked={brandLocked}
          state={sampleState}
          themes={[{ id: 'molten', name: 'Molten', description: '', pro: false }]}
          goals={[]}
          media={[]}
          onGoalCreated={vi.fn()}
          usesObs={true}
          addingToObs={false}
          onAddToObs={vi.fn()}
          onAddToStudio={vi.fn()}
        />
        <Toaster />
      </>
    )
  }

  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  return { host, client, Harness, getLatest: () => latest }
}

describe('StageEditor', () => {
  beforeEach(() => {
    previewFrames.length = 0
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    if (typeof HTMLDialogElement !== 'undefined') {
      HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
        this.setAttribute('open', '')
      }
      HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
        this.removeAttribute('open')
        this.dispatchEvent(new Event('close'))
      }
    }
    HTMLElement.prototype.setPointerCapture = vi.fn()
    HTMLElement.prototype.scrollIntoView = vi.fn()
    setViewportWidth(1280)
  })

  afterEach(async () => {
    vi.useRealTimers()
    await act(async () => {
      useLive.setState({ conn: null, remote: null, queue: null, links: null, labels: null })
      root?.unmount()
    })
    root = null
    document.body.innerHTML = ''
    currentToasts().forEach((t) => dismissToast(t.id))
    resetPreviewOverlayRegistry()
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth })
    window.matchMedia = originalMatchMedia
    globalThis.ResizeObserver = originalResizeObserver
    vi.restoreAllMocks()
  })

  it('supports zoom presets (Fit, 50%, 100%, 200%) via zoom menu and Ctrl/Cmd +/-/0 shortcuts while skipping inputs', async () => {
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))

    expect(host.querySelector('[data-testid="stage-size-chip"]')?.textContent).toBe('1920 × 1080')
    const surface = () => host.querySelector<HTMLElement>('[data-canvas-surface]')!
    const zoomReadout = () => host.querySelector('[data-testid="stage-zoom-percent"]')?.textContent
    const zoomMenuBtn = () => findButton(host, /^Zoom presets/)
    expect(zoomMenuBtn().getAttribute('aria-label')).toMatch(/^Zoom presets, \d+%$/)
    const isFitChecked = async () => {
      await act(async () => zoomMenuBtn().click())
      const menu = document.body.querySelector<HTMLElement>(
        '[role="menu"][aria-label="Zoom presets"]',
      )!
      const fitChecked = findMenuItem(menu, 'Fit').getAttribute('aria-checked')
      await act(async () => {
        menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      return fitChecked === 'true'
    }

    expect(surface().className).toContain('fc-stage-fit-canvas')
    expect(surface().closest('.fc-stage-fit-wrap')).not.toBeNull()
    expect(surface().style.aspectRatio).toMatch(/1920\s*\/\s*1080/)
    expect(await isFitChecked()).toBe(true)
    expect(document.activeElement).toBe(zoomMenuBtn())

    // Pick explicit presets from Zoom menu: 50%, 100%, 200%, Fit
    await pickMenuOption(zoomMenuBtn(), 'Zoom presets', '50%')
    expect(surface().className).not.toContain('fc-stage-fit-canvas')
    expect(surface().closest('.fc-stage-fit-wrap')).toBeNull()
    expect(surface().style.width).toBe('960px')
    expect(surface().style.height).toBe('540px')
    expect(zoomReadout()).toBe('50%')

    await pickMenuOption(zoomMenuBtn(), 'Zoom presets', '100%')
    expect(surface().style.width).toBe('1920px')
    expect(surface().style.height).toBe('1080px')
    expect(zoomReadout()).toBe('100%')

    await pickMenuOption(zoomMenuBtn(), 'Zoom presets', '200%')
    expect(surface().style.width).toBe('3840px')
    expect(surface().style.height).toBe('2160px')
    expect(zoomReadout()).toBe('200%')

    await pickMenuOption(zoomMenuBtn(), 'Zoom presets', 'Fit')
    expect(await isFitChecked()).toBe(true)

    // Ctrl/Cmd +/-/0 keyboard shortcuts
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '=', ctrlKey: true, bubbles: true }))
    })
    expect(zoomReadout()).toBe('50%')

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: '+', metaKey: true, shiftKey: true, bubbles: true }),
      )
    })
    expect(zoomReadout()).toBe('67%')

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '-', ctrlKey: true, bubbles: true }))
    })
    expect(zoomReadout()).toBe('50%')

    // Should ignore zoom shortcuts when focus is inside an editable input
    await act(async () => {
      const layer = host.querySelector<HTMLElement>(
        '[role="button"][aria-label^="Text: Live Now"]',
      )!
      layer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    const input = host.querySelector<HTMLInputElement>('input[type="number"]')!
    await act(async () => {
      input.focus()
      input.dispatchEvent(new KeyboardEvent('keydown', { key: '=', ctrlKey: true, bubbles: true }))
    })
    expect(zoomReadout()).toBe('50%')

    // Blur input and press Meta+0 to reset back to Fit
    await act(async () => {
      input.blur()
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '0', metaKey: true, bubbles: true }))
    })
    expect(await isFitChecked()).toBe(true)
  }, 15_000)

  it('nudges selected layers by 1 px normally and 10 px with Shift, and renders snap guides on drag', async () => {
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))

    const getLayer = () =>
      host.querySelector<HTMLElement>('[role="button"][aria-label^="Text: Live Now"]')!

    await act(async () => {
      getLayer().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(getLayer().getAttribute('aria-label')).toContain('at 201, 120,')

    await act(async () => {
      getLayer().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }),
      )
    })
    expect(getLayer().getAttribute('aria-label')).toContain('at 201, 130,')

    // Drag left onto x = 0 canvas edge and verify snap guide mounts during drag and clears on pointerup
    await pickMenuOption(findButton(host, /^Zoom presets/), 'Zoom presets', '100%')
    const surface = host.querySelector<HTMLElement>('[data-canvas-surface]')!
    await act(async () => {
      getLayer().dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 201, clientY: 130 }),
      )
    })
    await act(async () => {
      surface.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientX: 4, clientY: 120 }),
      )
    })
    expect(host.querySelector('[data-snap-guide="x"]')).not.toBeNull()
    expect(getLayer().getAttribute('aria-label')).toContain('at 0, 120,')

    await act(async () => {
      surface.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
    })
    expect(host.querySelector('[data-snap-guide="x"]')).toBeNull()
  })

  it('converts dock and inspector into focus-trapped Escape-closable drawers below 1024 px (including 375 px)', async () => {
    setViewportWidth(375)
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))

    // Desktop dock and inspector are omitted inline so canvas uses full width
    expect(host.querySelector('aside[aria-label="Layers dock"]')).toBeNull()
    expect(host.querySelector('aside[aria-label="Inspector"]')).toBeNull()

    const layersToggle = findButton(host, 'Layers')
    const inspectorToggle = findButton(host, 'Inspector')
    expect(layersToggle.getAttribute('aria-expanded')).toBe('false')

    // Open Layers drawer
    await act(async () => layersToggle.click())
    const drawer = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-modal="true"][aria-label="Layers"]',
    )!
    expect(drawer).toBeTruthy()
    expect(drawer.contains(document.activeElement)).toBe(true)

    // Tab wraps within drawer instead of leaving into canvas behind
    const focusables = [
      ...drawer.querySelectorAll<HTMLElement>(
        'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])',
      ),
    ]
    expect(focusables.length).toBeGreaterThan(1)
    const last = focusables[focusables.length - 1]!
    await act(async () => {
      last.focus()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    })
    expect(document.activeElement).toBe(focusables[0])

    // Escape closes drawer and restores focus to Layers toggle button
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('[role="dialog"][aria-label="Layers"]')).toBeNull()
    expect(document.activeElement).toBe(layersToggle)

    // Open Inspector drawer and close with Escape restoring focus to Inspector toggle
    await act(async () => inspectorToggle.click())
    expect(document.body.querySelector('[role="dialog"][aria-label="Inspector"]')).toBeTruthy()
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('[role="dialog"][aria-label="Inspector"]')).toBeNull()
    expect(document.activeElement).toBe(inspectorToggle)
  })

  it('keeps Test in-editor only while Send to stream calls client.test and Clear queue calls client.queueClear', async () => {
    const { host, client, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))

    // InfoTip accessible label must not collide with Test or Send to stream buttons
    expect(findButton(host, 'About editor vs live broadcast')).toBeTruthy()
    const streamNamedBtns = [...host.querySelectorAll<HTMLButtonElement>('button')].filter((b) =>
      /send to stream/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
    )
    expect(streamNamedBtns).toHaveLength(1)
    const testNamedBtns = [...host.querySelectorAll<HTMLButtonElement>('button')].filter((b) =>
      /\btest\b/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
    )
    expect(testNamedBtns).toHaveLength(1)

    // Test (editor-only preview)
    await act(async () => findButton(host, 'Test').click())
    expect(client.test).not.toHaveBeenCalled()
    expect(previewFrames).toHaveLength(1)
    expect(previewFrames[0]?.alert.kind).toBe('follow')

    // Pick another kind via split button menu, trigger Test and Send to stream
    const eventTrigger = findButton(host, /^Select alert event/)
    expect(eventTrigger.getAttribute('aria-label')).toBe('Select alert event, Follow')
    await pickMenuOption(eventTrigger, 'Alert event types', 'Sub')
    expect(eventTrigger.textContent).toContain('Sub')
    expect(eventTrigger.getAttribute('aria-label')).toBe('Select alert event, Sub')
    await act(async () => findButton(host, 'Test').click())
    expect(previewFrames).toHaveLength(2)
    expect(previewFrames[1]?.alert.kind).toBe('subscription')

    const sendBtn = findButton(host, /^Send to stream/)
    const sendDescId = sendBtn.getAttribute('aria-describedby')
    expect(sendDescId).toBeTruthy()
    expect(document.getElementById(sendDescId!)?.textContent).toContain('1 queued')
    await act(async () => sendBtn.click())
    await flush()
    expect(client.test).toHaveBeenCalledTimes(1)
    expect(client.test).toHaveBeenCalledWith('subscription')

    // Clear queue icon button: SR queueCount via aria-describedby, no duplicate title
    const clearBtn = findButton(host, 'Clear queue')
    expect(clearBtn.getAttribute('aria-label')).toBe('Clear queue')
    expect(clearBtn.hasAttribute('title')).toBe(false)
    const clearDescId = clearBtn.getAttribute('aria-describedby')
    expect(clearDescId).toBeTruthy()
    expect(document.getElementById(clearDescId!)?.textContent).toBe('Clear queue (1)')
    await act(async () => {
      clearBtn.dispatchEvent(new MouseEvent('pointerenter', { bubbles: true }))
    })
    await act(async () => clearBtn.click())
    await flush()
    expect(client.queueClear).toHaveBeenCalledTimes(1)
    expect(useLive.getState().queue?.waiting).toEqual([])
    expect(clearBtn.getAttribute('aria-describedby')).toBeNull()
    expect(document.getElementById(clearDescId!)).toBeNull()
  })

  it('renders empty card outside viewport and opens AddPanel with search focus', async () => {
    const { host, Harness } = renderStageHarness({
      initialOverlay: makeOverlay([]),
    })
    await act(async () => root!.render(<Harness />))

    const viewport = host.querySelector<HTMLElement>('[data-stage-viewport]')!
    const emptyRegion = host.querySelector<HTMLElement>(
      '[role="region"][aria-label="Empty overlay"]',
    )!
    expect(emptyRegion).toBeTruthy()
    expect(viewport.contains(emptyRegion)).toBe(false)

    const addButtons = [...host.querySelectorAll<HTMLButtonElement>('button')].filter((b) =>
      /^Add layer/.test(b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''),
    )
    expect(addButtons).toHaveLength(1)
    const addBtn = addButtons[0]!
    expect(addBtn.disabled).toBe(false)
    expect(findButton(host, 'About adding layers')).toBeTruthy()

    // Opening from empty overlay card opens AddPanel popover and focuses Search widgets
    await act(async () => findButton(host, 'Add your first layer').click())
    const addDialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    expect(addDialog).toBeTruthy()
    const search = addDialog.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
    expect(search).toBeTruthy()
    expect(document.activeElement).toBe(search)
  })

  it('restores focus to the dock Add button on Escape, and inserts via search+Enter at the bottom of the stack', async () => {
    const { host, Harness } = renderStageHarness({
      initialOverlay: makeOverlay([]),
    })
    await act(async () => root!.render(<Harness />))
    const addBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].filter((b) =>
      /^Add layer/.test(b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''),
    )[0]!
    await act(async () => findButton(host, 'Add your first layer').click())
    const search = document.body.querySelector<HTMLInputElement>(
      '[role="dialog"][aria-label="Add widget"] input[aria-label="Search widgets"]',
    )!

    // Escape closes AddPanel and returns focus to the dock Add button
    await act(async () => {
      search.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    expect(document.body.querySelector('[role="dialog"][aria-label="Add widget"]')).toBeNull()
    expect(document.activeElement).toBe(addBtn)

    // Reopen via dock Add button, search "text", and press Enter to insert and select it
    await act(async () => addBtn.click())
    const openDialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    const openSearch = openDialog.querySelector<HTMLInputElement>(
      'input[aria-label="Search widgets"]',
    )!
    expect(document.activeElement).toBe(openSearch)

    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setVal.call(openSearch, 'text')
      openSearch.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      openSearch.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })

    expect(host.querySelector('[role="region"][aria-label="Empty overlay"]')).toBeNull()
    expect(document.body.querySelector('[role="dialog"][aria-label="Add widget"]')).toBeNull()
    expect(
      host.querySelector('[role="button"][aria-label^="Text:"]')?.getAttribute('aria-pressed'),
    ).toBe('true')

    // Motion background inserts at the bottom of the layer stack
    await act(async () => findButton(host, /^Add layer/).click())
    const nextDialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    const nextSearch = nextDialog.querySelector<HTMLInputElement>(
      'input[aria-label="Search widgets"]',
    )!
    await act(async () => {
      setVal.call(nextSearch, 'motion background')
      nextSearch.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      nextSearch.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })
    const layerItems = [...host.querySelectorAll('section[aria-label="Layers"] ul > li')]
    expect(layerItems).toHaveLength(2)
    expect(layerItems[0]?.textContent).toContain('Text: Your text here')
    expect(layerItems[1]?.textContent).toContain('Hex pulse')
  })

  it('caps a layout at 40 layers and shows the exact limit message', async () => {
    const fullWidgets: Widget[] = Array.from({ length: 40 }, (_, i) => ({
      id: `l-${i}`,
      kind: 'layer',
      x: 40,
      y: 40,
      w: 160,
      h: 48,
      config: { type: 'text', text: `Layer ${i}`, color: '#ffffff' },
    }))
    const fullHarness = renderStageHarness({
      initialOverlay: makeOverlay(fullWidgets),
    })
    await act(async () => root!.render(<fullHarness.Harness />))
    await act(async () => findButton(fullHarness.host, /^Add layer/).click())
    const fullDialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    expect(fullDialog.textContent).toContain('A layout can hold up to 40 layers.')
    expect(fullDialog.textContent).toContain('Remove one first.')
    const fullSearch = fullDialog.querySelector<HTMLInputElement>(
      'input[aria-label="Search widgets"]',
    )!
    await act(async () => {
      fullSearch.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })
    expect(fullHarness.host.querySelectorAll('section[aria-label="Layers"] ul > li')).toHaveLength(
      40,
    )
  })

  it('disables Zoom out at Fit below 25%, disables Zoom in at 300%, and skips Ctrl/Cmd+Arrow on canvas', async () => {
    setViewportWidth(375)
    const cwSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get')
    cwSpy.mockImplementation(function (this: HTMLElement) {
      return this.dataset.stageViewport !== undefined ? 343 : 0
    })
    const chSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get')
    chSpy.mockImplementation(function (this: HTMLElement) {
      return this.dataset.stageViewport !== undefined ? 500 : 0
    })

    try {
      const { host, Harness } = renderStageHarness()
      await act(async () => root!.render(<Harness />))

      const zoomOutBtn = findButton(host, 'Zoom out')
      const zoomInBtn = findButton(host, 'Zoom in')
      expect(host.querySelector('[data-testid="stage-zoom-percent"]')?.textContent).toBe('16%')
      expect(zoomOutBtn.disabled).toBe(true)
      expect(zoomInBtn.disabled).toBe(false)

      // Ctrl+- does not zoom IN to 25% when already at 16% Fit
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: '-', ctrlKey: true, bubbles: true }),
        )
      })
      expect(host.querySelector('[data-testid="stage-zoom-percent"]')?.textContent).toBe('16%')

      // Zoom in goes to 25%, enabling Zoom out back to 16% Fit
      await act(async () => zoomInBtn.click())
      expect(host.querySelector('[data-testid="stage-zoom-percent"]')?.textContent).toBe('25%')
      expect(zoomOutBtn.disabled).toBe(false)
      await act(async () => zoomOutBtn.click())
      expect(host.querySelector('[data-testid="stage-zoom-percent"]')?.textContent).toBe('16%')
      expect(zoomOutBtn.disabled).toBe(true)

      // Step to 300% and verify Zoom in disables at ceiling
      for (let i = 0; i < 12; i += 1) {
        if (zoomInBtn.disabled) break
        await act(async () => zoomInBtn.click())
      }
      expect(host.querySelector('[data-testid="stage-zoom-percent"]')?.textContent).toBe('300%')
      expect(zoomInBtn.disabled).toBe(true)

      // Ctrl/Cmd+Arrow must not nudge selected canvas layer
      const layer = host.querySelector<HTMLElement>(
        '[role="button"][aria-label^="Text: Live Now"]',
      )!
      await act(async () => {
        layer.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true }),
        )
        layer.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', metaKey: true, bubbles: true }),
        )
      })
      expect(layer.getAttribute('aria-label')).toContain('at 200, 120,')
    } finally {
      cwSpy.mockRestore()
      chSpy.mockRestore()
    }
  })

  it('mounts AddPanel inside compact Layers drawer below 1024 px, restores focus on Escape, and keeps focus in Inspector drawer on remove', async () => {
    setViewportWidth(375)
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))

    // Open compact Layers drawer and launch inline AddPanel inside drawer
    const layersBtn = findButton(host, 'Layers')
    await act(async () => layersBtn.click())
    const layersDrawer = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Layers"]',
    )!
    const drawerButtons = [...layersDrawer.querySelectorAll<HTMLButtonElement>('button')]
    const drawerAddButtons = drawerButtons.filter((b) =>
      /^Add layer/.test(b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''),
    )
    expect(drawerAddButtons).toHaveLength(1)
    const addBtn = drawerAddButtons[0]!
    await act(async () => addBtn.click())

    const addDialog = layersDrawer.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    expect(addDialog).toBeTruthy()
    const search = addDialog.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
    expect(document.activeElement).toBe(search)

    // Tab inside inline AddPanel stays trapped inside Layers drawer
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    })
    expect(layersDrawer.contains(document.activeElement)).toBe(true)

    // First Escape closes only AddPanel, keeping Layers drawer open and restoring focus to Add
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(layersDrawer.querySelector('[role="dialog"][aria-label="Add widget"]')).toBeNull()
    expect(document.body.querySelector('[role="dialog"][aria-label="Layers"]')).toBeTruthy()
    expect(document.activeElement).toBe(addBtn)

    // Second Escape closes Layers drawer and restores focus to Layers toggle button
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('[role="dialog"][aria-label="Layers"]')).toBeNull()
    expect(document.activeElement).toBe(layersBtn)

    // Empty overlay card at 375 px opens Layers drawer with AddPanel inside and focuses search
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    const emptyHarness = renderStageHarness({ initialOverlay: makeOverlay([]) })
    await act(async () => root!.render(<emptyHarness.Harness />))
    await act(async () => findButton(emptyHarness.host, 'Add your first layer').click())
    const emptyDrawer = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Layers"]',
    )!
    const emptyAddDialog = emptyDrawer.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    expect(emptyAddDialog).toBeTruthy()
    const emptySearch = emptyAddDialog.querySelector<HTMLInputElement>(
      'input[aria-label="Search widgets"]',
    )!
    expect(document.activeElement).toBe(emptySearch)

    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    const nextHarness = renderStageHarness()
    await act(async () => root!.render(<nextHarness.Harness />))

    // Select Text layer, open Inspector drawer, verify delete keeps focus inside drawer
    const layer = nextHarness.host.querySelector<HTMLElement>(
      '[role="button"][aria-label^="Text: Live Now"]',
    )!
    await act(async () => {
      layer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => findButton(nextHarness.host, 'Inspector').click())
    const inspectorDrawer = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Inspector"]',
    )!
    const removeBtn = findButton(inspectorDrawer, 'Remove layer')
    await act(async () => removeBtn.click())

    expect(document.body.querySelector('[role="dialog"][aria-label="Inspector"]')).toBeTruthy()
    expect(inspectorDrawer.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('edits Position X/Y/W/H once without live clamping, supports Enter/Escape, disables controls when locked, and keeps exact <0.01 scale', async () => {
    const cwSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get')
    cwSpy.mockImplementation(function (this: HTMLElement) {
      return this.dataset.stageViewport !== undefined ? 60 : 0
    })
    const chSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get')
    chSpy.mockImplementation(function (this: HTMLElement) {
      return this.dataset.stageViewport !== undefined ? 50 : 0
    })

    try {
      const largeOverlay: Overlay = {
        ...makeOverlay(),
        width: 7680,
        height: 4320,
      }
      const { host, Harness } = renderStageHarness({ initialOverlay: largeOverlay })
      await act(async () => root!.render(<Harness />))

      // Canvas surface uses exact fit scale (< 0.01) instead of clamping to 0.01
      const surface = host.querySelector<HTMLElement>('[data-canvas-surface]')!
      expect(Number.parseFloat(surface.style.width)).toBeLessThan(70)

      const layer = host.querySelector<HTMLElement>(
        '[role="button"][aria-label^="Text: Live Now"]',
      )!
      await act(async () => {
        layer.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      })
      expect(layer.querySelector('[data-dimension-badge]')).toBeNull()
      expect(surface.querySelector('[data-dimension-badge="l-title"]')?.textContent).toBe(
        '320 × 80',
      )

      const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
      expect(inspector.querySelectorAll('h3')).toHaveLength(0)
      expect(inspector.textContent).not.toContain('Exact position')
      const labelTexts = [...inspector.querySelectorAll('label')].map((l) => l.textContent?.trim())
      expect(labelTexts.filter((t) => t === 'X')).toHaveLength(1)
      expect(labelTexts.filter((t) => t === 'W')).toHaveLength(1)

      const inputFor = (name: string) => {
        const lbl = [...inspector.querySelectorAll('label')].find(
          (l) => l.textContent?.trim() === name,
        )!
        return inspector.querySelector<HTMLInputElement>(`#${lbl.getAttribute('for')!}`)!
      }
      const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      const typeIn = async (input: HTMLInputElement, val: string) => {
        await act(async () => {
          input.focus()
          setVal.call(input, val)
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })
      }

      const wInput = inputFor('W')
      await typeIn(wInput, '2')
      expect(wInput.value).toBe('2')
      await act(async () => {
        wInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      expect(wInput.value).toBe('40')
      expect(layer.getAttribute('aria-label')).toContain('40 by 80')

      await typeIn(wInput, '999')
      await act(async () => {
        wInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(wInput.value).toBe('40')

      // Locking layer disables inspector buttons, inputs, and settings fieldset
      await act(async () => findButton(host, /^Lock Text: Live Now|^Lock Live Now/).click())
      expect(findButton(inspector, 'Duplicate').disabled).toBe(true)
      expect(findButton(inspector, 'Remove layer').disabled).toBe(true)
      expect(inputFor('W').disabled).toBe(true)
      expect(inspector.querySelector('fieldset')?.disabled).toBe(true)
    } finally {
      cwSpy.mockRestore()
      chSpy.mockRestore()
    }
  })

  it('renders loading, load error with Retry, save failure with Retry, and Saved state in OverlayEditor', async () => {
    let resolveLoad!: (o: Overlay) => void
    let failNextLoad = true
    const ov = makeOverlay()
    const overlaySpy = vi.fn().mockImplementation((id: string) => {
      if (failNextLoad) {
        return Promise.reject(
          new ApiError(500, 'load_failed', `Load failed for ${id}`, 'Try again in a moment.'),
        )
      }
      return new Promise<Overlay>((resolve) => {
        resolveLoad = resolve
      })
    })
    const saveOverlaySpy = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(500, 'disk_full', 'Disk full', 'Free space and try again.'),
      )
      .mockResolvedValueOnce({ ...ov, updated_at: 2000 })

    const client = {
      overlay: overlaySpy,
      saveOverlay: saveOverlaySpy,
      themes: vi
        .fn()
        .mockResolvedValue([{ id: 'molten', name: 'Molten', description: '', pro: false }]),
      goals: vi.fn().mockResolvedValue([]),
      credits: vi.fn().mockResolvedValue({
        followers: [],
        subs: [],
        gifters: [],
        tippers: [],
        raiders: [],
        mods: [],
      }),
      chatHighlight: vi.fn().mockResolvedValue(null),
      media: vi.fn().mockResolvedValue([]),
      links: vi.fn().mockResolvedValue(null),
      labels: vi.fn().mockResolvedValue(null),
      alertRules: vi.fn().mockResolvedValue([]),
      test: vi.fn(),
      queueClear: vi.fn(),
    } as unknown as FerroClient

    useLive.setState({ conn: { client } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <>
          <OverlayEditor id={ov.id} />
          <Toaster />
        </>,
      )
    })
    await flush()

    // Load error state + Retry
    expect(host.textContent).toContain('Load failed')
    failNextLoad = false
    await act(async () => findButton(host, 'Try again').click())

    // Loading state while overlay promise is pending
    expect(host.querySelector('[role="status"][aria-label="Loading overlay editor"]')).toBeTruthy()
    await act(async () => resolveLoad(structuredClone(ov)))
    await flush()

    // Saved initial state
    const statusBar = host.querySelector<HTMLElement>('[data-testid="overlay-status-bar"]')!
    expect(statusBar.textContent).toContain('Saved')

    // Dirty + Save failure -> inline error & Retry -> succeeds cleanly to Saved
    const layer = host.querySelector<HTMLElement>('[role="button"][aria-label^="Text: Live Now"]')!
    await act(async () => {
      layer.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    await act(async () => findButton(statusBar, 'Save').click())
    await flush()

    expect(statusBar.querySelector('[role="alert"]')).toBeTruthy()
    expect(findButton(statusBar, 'Retry')).toBeTruthy()

    await act(async () => findButton(statusBar, 'Retry').click())
    await flush()
    expect(saveOverlaySpy).toHaveBeenCalledTimes(2)
    expect(statusBar.textContent).toContain('Saved')
  })

  it('inserts from AddPanel through OverlayEditor, selects the widget, and supports Undo/Redo', async () => {
    const ov = makeOverlay()
    const client = {
      overlay: vi.fn().mockResolvedValue(structuredClone(ov)),
      saveOverlay: vi.fn().mockResolvedValue(ov),
      themes: vi
        .fn()
        .mockResolvedValue([{ id: 'molten', name: 'Molten', description: '', pro: false }]),
      goals: vi.fn().mockResolvedValue([]),
      credits: vi.fn().mockResolvedValue({
        followers: [],
        subs: [],
        gifters: [],
        tippers: [],
        raiders: [],
        mods: [],
      }),
      chatHighlight: vi.fn().mockResolvedValue(null),
      media: vi.fn().mockResolvedValue([]),
      links: vi.fn().mockResolvedValue(null),
      labels: vi.fn().mockResolvedValue(null),
      alertRules: vi.fn().mockResolvedValue([]),
      test: vi.fn(),
      queueClear: vi.fn(),
    } as unknown as FerroClient

    useLive.setState({ conn: { client } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <>
          <OverlayEditor id={ov.id} />
          <Toaster />
        </>,
      )
    })
    await flush()

    const statusBar = host.querySelector<HTMLElement>('[data-testid="overlay-status-bar"]')!
    expect(statusBar.textContent).toContain('Saved')
    expect(host.querySelectorAll('section[aria-label="Layers"] ul > li')).toHaveLength(2)

    await act(async () => findButton(host, /^Add layer/).click())
    const addDialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    expect(addDialog).toBeTruthy()
    const search = addDialog.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
    expect(document.activeElement).toBe(search)

    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setVal.call(search, 'chat box')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      search.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })

    expect(document.body.querySelector('[role="dialog"][aria-label="Add widget"]')).toBeNull()
    expect(host.querySelectorAll('section[aria-label="Layers"] ul > li')).toHaveLength(3)
    expect(statusBar.textContent).toContain('Unsaved')
    const selectedBtn = host.querySelector<HTMLElement>(
      '[data-canvas-surface] [role="button"][aria-pressed="true"]',
    )
    expect(selectedBtn?.getAttribute('aria-label')).toContain('Chat')

    await act(async () => findButton(host, 'Undo').click())
    expect(host.querySelectorAll('section[aria-label="Layers"] ul > li')).toHaveLength(2)
    expect(statusBar.textContent).toContain('Saved')

    await act(async () => findButton(host, 'Redo').click())
    expect(host.querySelectorAll('section[aria-label="Layers"] ul > li')).toHaveLength(3)
    expect(statusBar.textContent).toContain('Unsaved')
  })

  it('Escape deselects the selected layer unless focus is in a field or a dialog is open (R4-2)', async () => {
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))
    const selectedLayer = () =>
      host.querySelector<HTMLElement>('[data-canvas-surface] [role="button"][aria-pressed="true"]')

    const row = [
      ...host.querySelectorAll<HTMLButtonElement>('section[aria-label="Layers"] ul > li > button'),
    ].find((b) => b.textContent?.includes('Live Now') || b.textContent?.includes('Text'))!
    await act(async () => row.click())
    expect(selectedLayer()).not.toBeNull()

    // Escape inside an inspector field must not drop the selection (it cancels the edit)
    const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      'aside[aria-label="Inspector"] input, aside[aria-label="Inspector"] textarea',
    )!
    await act(async () => {
      field.focus()
      field.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    expect(selectedLayer()).not.toBeNull()

    // Escape from the layers list or the canvas clears the selection
    await act(async () => {
      row.focus()
      row.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    expect(selectedLayer()).toBeNull()
    expect(host.querySelector('aside[aria-label="Inspector"]')?.textContent).toContain(
      'Select a layer',
    )
  })

  it('focuses the new layer on the canvas after inserting from Add, at desktop and compact widths (R4-4)', async () => {
    const insertViaSearch = async (host: HTMLElement) => {
      const dialog = document.body.querySelector<HTMLElement>(
        '[role="dialog"][aria-label="Add widget"]',
      )!
      const search = dialog.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
      const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setVal.call(search, 'text')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => {
        search.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        )
      })
      await flush(6)
      await act(async () => {
        await new Promise((r) => setTimeout(r, 60))
      })
      return host
    }

    // Desktop
    {
      const { host, Harness } = renderStageHarness()
      await act(async () => root!.render(<Harness />))
      await act(async () => findButton(host, /^Add layer/).click())
      await insertViaSearch(host)
      const active = document.activeElement as HTMLElement | null
      expect(active?.getAttribute('role')).toBe('button')
      expect(active?.getAttribute('aria-pressed')).toBe('true')
      expect(active?.getAttribute('aria-label') ?? '').toMatch(/^Text: Your text here layer at/)
      expect(host.querySelector('aside[aria-label="Inspector"]')?.textContent).toContain('Text')
      await act(async () => root?.unmount())
      root = null
      document.body.innerHTML = ''
    }

    // Compact: Layers drawer closes after insert; focus must land on the new layer, not the toggle
    setViewportWidth(375)
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))
    await act(async () => findButton(host, 'Layers').click())
    await act(async () => findButton(document.body, /^Add layer/).click())
    await insertViaSearch(host)
    expect(document.body.querySelector('[role="dialog"][aria-label="Layers"]')).toBeNull()
    const active = document.activeElement as HTMLElement | null
    expect(active?.getAttribute('aria-label') ?? '').toMatch(/^Text: Your text here layer at/)
  })

  it('closes the Layers drawer on one Escape even while an unrelated info tip is still fading out (R4-5)', async () => {
    setViewportWidth(375)
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))
    await act(async () => findButton(host, 'Layers').click())
    const drawer = document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Layers"]')!

    // Tab through the (i) tip, which opens its bubble on focus and hides it ~120 ms after blur
    const tipBtn = findButton(drawer, 'About adding layers')
    await act(async () => tipBtn.focus())
    expect(document.body.querySelector('[role="tooltip"]')).not.toBeNull()
    const row = drawer.querySelector<HTMLButtonElement>(
      'section[aria-label="Layers"] ul > li > button',
    )!
    await act(async () => row.focus())
    expect(document.body.querySelector('[role="tooltip"]')).not.toBeNull()

    await act(async () => {
      row.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    expect(document.body.querySelector('[role="dialog"][aria-label="Layers"]')).toBeNull()
  })

  it('keeps TopBar as a slim single primary action row, places Option A controls in StageBottomBar, and styles View toggles with Arc tokens', async () => {
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))

    const header = host.querySelector('header')!
    const bottomBar = host.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')!
    expect(header).toBeTruthy()
    expect(bottomBar).toBeTruthy()

    // Top bar keeps back link, title, size chip, Saved/Unsaved, Stream URL, and ONLY ONE primary CTA (Add to OBS)
    const primaryInHeader = [...header.querySelectorAll('button')].filter((b) =>
      b.className.includes('bg-btn-primary'),
    )
    expect(primaryInHeader.map((b) => b.textContent?.trim())).toEqual(['Add to OBS'])
    expect(header.querySelector('button[aria-label^="Select alert event"]')).toBeNull()
    expect(header.querySelector('[data-testid="stage-zoom-percent"]')).toBeNull()

    // Even when dirty, Add to OBS stays the only primary button in the top bar
    const layer = host.querySelector<HTMLElement>('[role="button"][aria-label^="Text: Live Now"]')!
    await act(async () => {
      layer.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    // Confirm Undo, Zoom, split Test alert controls live in bottom bar and Grid/Snap use Arc soft tint
    expect(bottomBar.querySelector('button[aria-label^="Select alert event"]')).toBeTruthy()
    expect(bottomBar.querySelector('[data-testid="stage-zoom-percent"]')).toBeTruthy()
    expect(findButton(bottomBar, 'Undo')).toBeTruthy()
    expect(findButton(bottomBar, 'Redo')).toBeTruthy()
    expect(findButton(bottomBar, 'Test').className).not.toContain('bg-btn-soft')
    expect(findButton(bottomBar, /^Send to stream/).className).not.toContain('bg-btn-soft')

    const previewBtn = findButton(bottomBar, 'Preview')
    const gridBtn = findButton(bottomBar, 'Grid')
    const snapBtn = findButton(bottomBar, 'Snap')
    expect(previewBtn.getAttribute('aria-label')).toBe('Preview')
    expect(previewBtn.getAttribute('aria-pressed')).toBe('true')
    await act(async () => previewBtn.click())
    expect(previewBtn.getAttribute('aria-label')).toBe('Preview')
    expect(previewBtn.getAttribute('aria-pressed')).toBe('false')
    await act(async () => previewBtn.click())
    expect(previewBtn.getAttribute('aria-pressed')).toBe('true')
    expect(gridBtn.getAttribute('aria-pressed')).toBe('true')
    expect(snapBtn.getAttribute('aria-pressed')).toBe('true')
    expect(gridBtn.className).not.toContain('bg-btn-soft')
    expect(snapBtn.className).not.toContain('bg-btn-soft')
    expect(gridBtn.className).toContain('bg-accent-soft')
    expect(snapBtn.className).toContain('bg-accent-soft')

    await act(async () => gridBtn.click())
    expect(gridBtn.getAttribute('aria-pressed')).toBe('false')
    expect(gridBtn.className).not.toContain('bg-accent-soft')
  })

  it('persists editor-only backdrop choices via the backdrop menu in localStorage without dirtying or modifying the overlay', async () => {
    window.localStorage.clear()
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))

    const surface = () => host.querySelector<HTMLElement>('[data-canvas-surface]')!
    const backdropTrigger = () => findButton(host, /^Backdrop:/)
    expect(backdropTrigger().textContent).toContain('Mixed arena')
    expect(backdropTrigger().getAttribute('aria-label')).toBe('Backdrop: Mixed arena')
    expect(surface().dataset.canvasBackdrop).toBe('mixed')
    expect(surface().querySelector('[data-backdrop-layer="mixed"] svg')).toBeTruthy()
    expect(surface().querySelectorAll('img')).toHaveLength(0)

    await pickMenuOption(backdropTrigger(), 'Canvas backdrop', 'Bright snow')
    expect(backdropTrigger().textContent).toContain('Bright snow')
    expect(surface().dataset.canvasBackdrop).toBe('bright')
    expect(window.localStorage.getItem('fc-stage-canvas-backdrop')).toBe('bright')
    expect(host.querySelector('[data-testid="overlay-status-bar"]')?.textContent).toContain('Saved')

    // Remount remembers stored backdrop choice
    await act(async () => root!.unmount())
    root = createRoot(host)
    await act(async () => root!.render(<Harness />))
    expect(backdropTrigger().textContent).toContain('Bright snow')
    expect(surface().dataset.canvasBackdrop).toBe('bright')
    window.localStorage.clear()
  })

  it('applies Clean glass / Solid minimal / Bold streamer across main-scene widgets via Scene widget theme without altering default overlays', async () => {
    const mainWidgets: Widget[] = [
      {
        id: 'v',
        kind: 'viewers',
        x: 40,
        y: 40,
        w: 220,
        h: 48,
        config: { platforms: ['twitch'], theme: 'molten' },
      },
      {
        id: 'g',
        kind: 'goal',
        x: 40,
        y: 110,
        w: 460,
        h: 100,
        config: { goal_id: 'g1', theme: 'molten' },
      },
      {
        id: 'l',
        kind: 'label',
        x: 40,
        y: 230,
        w: 380,
        h: 52,
        config: { source: 'latest_follower', template: 'Latest: {value}', theme: 'molten' },
      },
      {
        id: 'c',
        kind: 'chat',
        x: 1400,
        y: 80,
        w: 420,
        h: 360,
        config: {
          platforms: [],
          max_messages: 20,
          fade_after_s: null,
          show_badges: true,
          show_platform: true,
          hide_commands: true,
          hide_bots: true,
          font_size: 20,
          theme: 'molten',
        },
      },
      {
        id: 'e',
        kind: 'events',
        x: 1400,
        y: 500,
        w: 420,
        h: 280,
        config: { kinds: ['follow'], max_items: 5, theme: 'molten' },
      },
    ]
    const { host, Harness } = renderStageHarness({ initialOverlay: makeOverlay(mainWidgets) })
    await act(async () => root!.render(<Harness />))

    const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
    const lbl = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent === 'Scene widget theme',
    )!
    expect(lbl).toBeTruthy()
    const select = inspector.querySelector<HTMLSelectElement>(`#${lbl.getAttribute('for')!}`)!
    expect(select.value).toBe('')

    await act(async () => {
      select.value = 'builtin.clean-glass'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(select.value).toBe('builtin.clean-glass')

    // Select Chat widget: switch to Style tab, Inspector WidgetSettings reflects Theme style = builtin.clean-glass
    const chatBtn = host.querySelector<HTMLElement>('[role="button"][aria-label^="Chat widget"]')!
    await act(async () => {
      chatBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      findButton(inspector, 'Style').click()
    })
    const styleLbl = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent === 'Theme style',
    )!
    const styleSel = inspector.querySelector<HTMLSelectElement>(
      `#${styleLbl.getAttribute('for')!}`,
    )!
    expect(styleSel.value).toBe('builtin.clean-glass')
  })

  it('keeps Mixed arena backdrop and adds new styleable widgets in Clean glass when styleable widgets start in Clean glass alongside molten alerts', async () => {
    const seededLike: Widget[] = [
      {
        id: 'a',
        kind: 'alerts',
        x: 560,
        y: 80,
        w: 800,
        h: 360,
        config: { theme: 'molten', rule_ids: null },
      },
      {
        id: 'g',
        kind: 'goal',
        x: 40,
        y: 110,
        w: 460,
        h: 100,
        config: { goal_id: 'g1', theme: 'daylight', style: { variant: 'clean_glass' } },
      },
    ]
    const { host, Harness } = renderStageHarness({ initialOverlay: makeOverlay(seededLike) })
    await act(async () => root!.render(<Harness />))

    expect(host.querySelector<HTMLElement>('[data-canvas-surface]')?.dataset.canvasBackdrop).toBe(
      'mixed',
    )
    const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
    const sceneLbl = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent === 'Scene widget theme',
    )!
    expect(
      inspector.querySelector<HTMLSelectElement>(`#${sceneLbl.getAttribute('for')!}`)!.value,
    ).toBe('builtin.clean-glass')

    await act(async () => findButton(host, /^Add layer/).click())
    const addDialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    const search = addDialog.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setVal.call(search, 'stream label')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      search.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })

    const labelBtn = host.querySelector<HTMLElement>('[role="button"][aria-label^="Label widget"]')!
    await act(async () => {
      labelBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      findButton(inspector, 'Style').click()
    })
    const styleLbl = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent === 'Theme style',
    )!
    expect(
      inspector.querySelector<HTMLSelectElement>(`#${styleLbl.getAttribute('for')!}`)!.value,
    ).toBe('builtin.clean-glass')
  })

  describe.each([
    ['an empty board', [] as Widget[]],
    [
      'a scene with only an alert box',
      [
        {
          id: 'a',
          kind: 'alerts',
          x: 560,
          y: 80,
          w: 800,
          h: 360,
          config: { theme: 'molten', rule_ids: null },
        },
      ] as Widget[],
    ],
  ])('new styleable widgets on %s', (_name, startWidgets) => {
    it('start in Clean glass, show it in the scene picker, and leave alerts untouched', async () => {
      const { host, Harness, getLatest } = renderStageHarness({
        initialOverlay: makeOverlay(startWidgets),
      })
      await act(async () => root!.render(<Harness />))
      await flush()

      await act(async () =>
        (startWidgets.length === 0
          ? findButton(host, 'Add your first layer')
          : findButton(host, /^Add layer/)
        ).click(),
      )
      const addDialog = document.body.querySelector<HTMLElement>(
        '[role="dialog"][aria-label="Add widget"]',
      )!
      const search = addDialog.querySelector<HTMLInputElement>(
        'input[aria-label="Search widgets"]',
      )!
      const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setVal.call(search, 'goal bar')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => {
        search.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        )
      })

      const added = getLatest().widgets.at(-1)!
      expect(added.kind).toBe('goal')
      if (added.kind === 'goal') {
        expect(added.config.theme).toBe('daylight')
        expect(added.config.style?.variant).toBe('clean_glass')
      }
      const alerts = getLatest().widgets.find((w) => w.kind === 'alerts')
      if (alerts?.kind === 'alerts') {
        expect(alerts.config.theme).toBe('molten')
        expect(alerts.config.style).toBeUndefined()
      }

      // Escape drops the selection so the inspector shows the scene-wide picker.
      await flush()
      await act(async () => {
        ;(document.activeElement as HTMLElement | null)?.blur()
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
      const sceneLbl = [...inspector.querySelectorAll('label')].find(
        (l) => l.textContent === 'Scene widget theme',
      )!
      expect(
        inspector.querySelector<HTMLSelectElement>(`#${sceneLbl.getAttribute('for')!}`)!.value,
      ).toBe('builtin.clean-glass')
    })
  })

  it('keeps following the scene own style when it already has styleable widgets', async () => {
    const { host, Harness, getLatest } = renderStageHarness({
      initialOverlay: makeOverlay([
        {
          id: 'g',
          kind: 'goal',
          x: 40,
          y: 110,
          w: 460,
          h: 100,
          config: { goal_id: 'g1', theme: 'molten' },
        },
      ]),
    })
    await act(async () => root!.render(<Harness />))
    await flush()
    await act(async () => findButton(host, /^Add layer/).click())
    const addDialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    const search = addDialog.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setVal.call(search, 'stream label')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      search.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })
    const added = getLatest().widgets.at(-1)!
    expect(added.kind).toBe('label')
    if (added.kind === 'label') {
      expect(added.config.theme).toBe('molten')
      expect(added.config.style?.variant).not.toBe('clean_glass')
    }
  })

  it('offline first run renders starter Main in Clean glass and AddPanel styles new widgets with only Sparky peeks bundled', async () => {
    const engine = new DemoEngine({
      autoplay: false,
      latencyMs: 0,
      setupDone: true,
      designs: [DEFAULT_ALERT],
    })
    try {
      const client = new FerroClient({
        base: engine.base,
        token: DEMO_TOKEN,
        fetch: engine.fetch,
      })
      const starter = await client.createOverlay('Main', 'starter')
      await client.setActiveAlertDesign(DEFAULT_ALERT_ID)
      const designs = await client.designs()
      expect(designs.map((d) => d.id)).toEqual([DEFAULT_ALERT_ID])

      // Confirm Main starter widgets use Clean glass without loading builtin.clean-glass from the engine.
      expect(starter.design).toBeNull()
      expect(
        starter.widgets.some((w) => w.kind === 'chat' && w.config.style?.variant === 'clean_glass'),
      ).toBe(true)

      const { host, Harness, getLatest } = renderStageHarness({
        initialOverlay: starter,
        clientOverrides: {
          designs: ((k?: string) => client.designs(k as never)) as FerroClient['designs'],
        },
      })
      await act(async () => root!.render(<Harness />))
      await act(async () => {
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(host.querySelector<HTMLElement>('[data-canvas-surface]')?.dataset.canvasBackdrop).toBe(
        'mixed',
      )
      const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
      const sceneLbl = [...inspector.querySelectorAll('label')].find(
        (l) => l.textContent === 'Scene widget theme',
      )!
      expect(
        inspector.querySelector<HTMLSelectElement>(`#${sceneLbl.getAttribute('for')!}`)!.value,
      ).toBe('builtin.clean-glass')

      await act(async () => findButton(host, /^Add layer/).click())
      const addDialog = document.body.querySelector<HTMLElement>(
        '[role="dialog"][aria-label="Add widget"]',
      )!
      const search = addDialog.querySelector<HTMLInputElement>(
        'input[aria-label="Search widgets"]',
      )!
      const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setVal.call(search, 'stream label')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => {
        search.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        )
      })

      const addedLabel = getLatest().widgets.at(-1)!
      expect(addedLabel.kind).toBe('label')
      const cleanGlassStyles = WIDGET_THEME_STYLE_OPTIONS.find(
        (o) => o.id === 'builtin.clean-glass',
      )!.styles
      if (addedLabel.kind === 'label') {
        expect(addedLabel.config.theme).toBe('daylight')
        expect(addedLabel.config.style?.variant).toBe('clean_glass')
        expect(addedLabel.config.style?.accent).toBe(cleanGlassStyles.label.accent)
        expect(addedLabel.config.style?.background).toBe(cleanGlassStyles.label.background)
      }
    } finally {
      engine.dispose()
    }
  })

  it('prefers cloud client.designs() over built-in preset fallback when overlay.design is set', async () => {
    const cloudCleanGlass: ThemeDesign = {
      schema: 5,
      id: 'builtin.clean-glass',
      kind: 'theme',
      name: 'Cloud Clean Glass',
      description: 'Updated in cloud',
      tags: { style: 'minimal', motion: 'smooth' },
      pro: false,
      built_in: true,
      branded: true,
      origin: { type: 'built_in', from: null },
      created_at: 1,
      updated_at: 2,
      content: {
        alert_design: DEFAULT_ALERT_ID,
        scenes: [
          {
            key: 'in_game',
            name: 'Game',
            width: 1920,
            height: 1080,
            background: '#10141c',
            layers: [
              {
                id: 'cloud-label',
                kind: 'label',
                x: 40,
                y: 40,
                w: 400,
                h: 56,
                config: {
                  source: 'latest_follower',
                  template: '{value}',
                  theme: 'daylight',
                  style: {
                    variant: 'clean_glass',
                    accent: '#7c3aed',
                    text: '#0f172a',
                    background: '#f8fafce6',
                    radius: 24,
                    font: 'Hanken Grotesk',
                  },
                },
              },
            ],
          },
        ],
      },
    }
    const { host, Harness, getLatest } = renderStageHarness({
      initialOverlay: {
        ...makeOverlay([]),
        design: { id: 'builtin.clean-glass', scene: 'in_game', branded: true },
      },
      clientOverrides: {
        designs: vi.fn().mockResolvedValue([cloudCleanGlass]),
      },
    })
    await act(async () => root!.render(<Harness />))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    await act(async () => findButton(host, /^Add layer/).click())
    const addDialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Add widget"]',
    )!
    const search = addDialog.querySelector<HTMLInputElement>('input[aria-label="Search widgets"]')!
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setVal.call(search, 'stream label')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      search.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })

    const added = getLatest().widgets.at(-1)!
    expect(added.kind).toBe('label')
    if (added.kind === 'label') {
      expect(added.config.style?.accent).toBe('#7c3aed')
      expect(added.config.style?.radius).toBe(24)
    }
  })

  it('shows Mixed when widgets disagree, resets to Default from Mixed, and skips locked widgets', async () => {
    const mainWidgets: Widget[] = [
      {
        id: 'g',
        kind: 'goal',
        x: 40,
        y: 110,
        w: 460,
        h: 100,
        config: { goal_id: 'g1', theme: 'molten' },
      },
      {
        id: 'l-locked',
        kind: 'label',
        x: 40,
        y: 230,
        w: 380,
        h: 52,
        locked: true,
        config: {
          source: 'latest_follower',
          template: 'Latest: {value}',
          theme: 'daylight',
          style: { variant: 'clean_glass', background: '#f8fafce6', text: '#0f172a' },
        },
      },
    ]
    const { host, Harness } = renderStageHarness({ initialOverlay: makeOverlay(mainWidgets) })
    await act(async () => root!.render(<Harness />))

    const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
    const lbl = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent === 'Scene widget theme',
    )!
    const sceneSelect = inspector.querySelector<HTMLSelectElement>(`#${lbl.getAttribute('for')!}`)!
    expect(sceneSelect.value).toBe('mixed')
    const mixedOpt = [...sceneSelect.options].find((o) => o.value === 'mixed')
    expect(mixedOpt?.disabled).toBe(true)
    expect(mixedOpt?.textContent).toBe('Mixed')

    // Apply Solid minimal: unlocked Goal updates, locked Label stays Clean glass
    await act(async () => {
      sceneSelect.value = 'builtin.solid-minimal'
      sceneSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const goalBtn = host.querySelector<HTMLElement>('[role="button"][aria-label^="Goal widget"]')!
    await act(async () => {
      goalBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      findButton(inspector, 'Style').click()
    })
    const styleLbl = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent === 'Theme style',
    )!
    expect(
      inspector.querySelector<HTMLSelectElement>(`#${styleLbl.getAttribute('for')!}`)!.value,
    ).toBe('builtin.solid-minimal')

    const labelBtn = host.querySelector<HTMLElement>('[role="button"][aria-label^="Label widget"]')!
    await act(async () => {
      labelBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    expect(
      inspector.querySelector<HTMLSelectElement>(`#${styleLbl.getAttribute('for')!}`)!.value,
    ).toBe('builtin.clean-glass')

    // Deselect and reset from Mixed -> Default (''): unlocked Goal resets, locked Label stays Clean glass
    await act(async () => {
      host
        .querySelector<HTMLElement>('[data-canvas-surface]')!
        .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    const sceneSelect2 = inspector.querySelector<HTMLSelectElement>(
      `#${[...inspector.querySelectorAll('label')].find((l) => l.textContent === 'Scene widget theme')!.getAttribute('for')!}`,
    )!
    expect(sceneSelect2.value).toBe('mixed')
    await act(async () => {
      sceneSelect2.value = ''
      sceneSelect2.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {
      goalBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    expect(
      inspector.querySelector<HTMLSelectElement>(
        `#${[...inspector.querySelectorAll('label')].find((l) => l.textContent === 'Theme style')!.getAttribute('for')!}`,
      )!.value,
    ).toBe('')
    await act(async () => {
      labelBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    expect(
      inspector.querySelector<HTMLSelectElement>(
        `#${[...inspector.querySelectorAll('label')].find((l) => l.textContent === 'Theme style')!.getAttribute('for')!}`,
      )!.value,
    ).toBe('builtin.clean-glass')
  })

  it('switches Layout | Style tabs, applies style across unlocked widgets in one undo step, saves user theme, and enforces locked widgets read-only', async () => {
    const initialWidgets: Widget[] = [
      {
        id: 'g1',
        kind: 'goal',
        x: 40,
        y: 40,
        w: 460,
        h: 108,
        config: { goal_id: 'g1', theme: 'molten' },
      },
      {
        id: 'c1',
        kind: 'chat',
        x: 40,
        y: 180,
        w: 420,
        h: 220,
        config: {
          platforms: ['twitch'],
          max_messages: 6,
          fade_after_s: null,
          show_badges: true,
          show_platform: true,
          hide_commands: false,
          hide_bots: false,
          font_size: 20,
          theme: 'molten',
        },
      },
      {
        id: 'l-locked',
        kind: 'label',
        x: 520,
        y: 40,
        w: 360,
        h: 56,
        locked: true,
        config: {
          source: 'latest_follower',
          template: 'Latest: {value}',
          theme: 'daylight',
          style: {
            variant: 'clean_glass',
            accent: '#0369a1',
            text: '#0f172a',
            background: '#f8fafce6',
          },
        },
      },
      {
        id: 'a1',
        kind: 'alerts',
        x: 920,
        y: 40,
        w: 400,
        h: 200,
        config: { theme: 'molten', rule_ids: null },
      },
    ]

    const storedThemes: WidgetDesign[] = []
    const createDesign = vi.fn(async (d: WidgetDesign) => {
      const saved: WidgetDesign = { ...d, id: `user.theme-${storedThemes.length + 1}` }
      storedThemes.push(saved)
      return saved
    })
    const designs = vi.fn(async () => storedThemes)

    useLive.setState({
      conn: {
        client: {
          alertRules: vi.fn().mockResolvedValue([]),
          test: vi.fn().mockResolvedValue({ ok: true, event_id: 'ev-1' }),
          queueClear: vi
            .fn()
            .mockResolvedValue({ paused: false, muted: false, playing: null, waiting: [] }),
          createDesign,
          designs,
        },
      } as never,
    })

    let latestWidgets: Widget[] = initialWidgets
    function HistoryHarness() {
      const hist = useHistory<Overlay>(makeOverlay(initialWidgets))
      latestWidgets = hist.value.widgets
      return (
        <>
          <StageEditor
            overlay={hist.value}
            dirty={hist.canUndo}
            saving={false}
            saveError={null}
            canUndo={hist.canUndo}
            canRedo={hist.canRedo}
            onUndo={hist.undo}
            onRedo={hist.redo}
            onSave={vi.fn()}
            onDiscard={vi.fn()}
            onWidgets={(widgets, opts) => hist.set((prev) => ({ ...prev, widgets }), opts)}
            brandLocked={false}
            state={sampleState}
            themes={[{ id: 'molten', name: 'Molten', description: '', pro: false }]}
            goals={[
              {
                id: 'g1',
                title: 'Sub goal',
                kind: 'subs',
                target: 50,
                current: 10,
                currency: null,
                starts_at: 0,
                ends_at: null,
              },
            ]}
            media={[]}
            onGoalCreated={vi.fn()}
            usesObs={true}
            addingToObs={false}
            onAddToObs={vi.fn()}
            onAddToStudio={vi.fn()}
          />
          <Toaster />
        </>
      )
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<HistoryHarness />))
    await flush()

    const goalBtn = host.querySelector<HTMLElement>('[role="button"][aria-label^="Goal widget"]')!
    await act(async () => {
      goalBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
    const tabs = [...inspector.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Layout', 'Style', 'Code'])
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true')
    expect(inspector.textContent).toContain('Position & size')

    // ArrowRight navigates cleanly to Style tab
    await act(async () => {
      tabs[0]!.focus()
      tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true')
    expect(inspector.textContent).not.toContain('Position & size')

    // Select Solid minimal then override Accent colour -> Custom keeps variant: solid_minimal
    const styleLabel = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent === 'Theme style',
    )!
    const styleSelect = inspector.querySelector<HTMLSelectElement>(
      `#${styleLabel.getAttribute('for')!}`,
    )!
    await act(async () => {
      styleSelect.value = 'builtin.solid-minimal'
      styleSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => findButton(inspector, /Accent \(bar\)/).click())
    const popover = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Accent (bar) colour"]',
    )!
    await act(async () =>
      popover
        .querySelector<HTMLButtonElement>('button[aria-label="Select colour #f26b1d"]')!
        .click(),
    )
    expect(styleSelect.value).toBe('custom')
    expect((latestWidgets[0] as Extract<Widget, { kind: 'goal' }>).config.style?.variant).toBe(
      'solid_minimal',
    )

    // Apply to all copies sparse overrides onto unlocked Chat, skips locked Label & Alerts in ONE undo step
    await act(async () => findButton(inspector, 'Apply to all').click())
    const chatAfter = latestWidgets[1] as Extract<Widget, { kind: 'chat' }>
    const lockedLabelAfter = latestWidgets[2] as Extract<Widget, { kind: 'label' }>
    const alertsAfter = latestWidgets[3] as Extract<Widget, { kind: 'alerts' }>
    expect(chatAfter.config.style?.accent).toBe('#f26b1d')
    expect(chatAfter.config.style?.variant).toBe('solid_minimal')
    expect(validateWidgetStyle(chatAfter.config.style)).toBeNull()
    expect(lockedLabelAfter.config.style?.accent).toBe('#0369a1')
    expect(alertsAfter.config.style).toBeUndefined()

    // One undo reverts Apply to all cleanly
    await act(async () => findButton(host, /^Undo/).click())
    expect((latestWidgets[1] as Extract<Widget, { kind: 'chat' }>).config.style).toBeUndefined()
    expect((latestWidgets[0] as Extract<Widget, { kind: 'goal' }>).config.style?.accent).toBe(
      '#f26b1d',
    )

    // Save as my theme creates WidgetDesign and selects it under My themes WITHOUT pushing an extra undo step
    const undoCountBeforeSave = (latestWidgets[0] as Extract<Widget, { kind: 'goal' }>).config.style
      ?.accent
    expect(undoCountBeforeSave).toBe('#f26b1d')
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => findButton(inspector, 'Save as my theme').click())
    const saveDialog = document.body.querySelector<HTMLDialogElement>(
      'dialog[aria-label="Save as my theme"][open]',
    )!
    expect(saveDialog).toBeTruthy()
    const nameInput = saveDialog.querySelector<HTMLInputElement>('input')!
    await act(async () => {
      setVal.call(nameInput, 'Warm broadcast')
      nameInput.dispatchEvent(new Event('change', { bubbles: true }))
      findButton(saveDialog, 'Save theme').click()
    })
    await flush()
    expect(createDesign).toHaveBeenCalledTimes(1)
    expect(validateDesign(createDesign.mock.calls[0]![0]!)).toBeNull()
    expect([...styleSelect.options].some((o) => o.value === 'design:user.theme-1')).toBe(true)
    // Save as my theme never mutates the widget (never infers user theme from overrides)
    expect(styleSelect.value).toBe('custom')

    // Explicitly choosing the saved theme sets design_id and selects it ONLY on that widget
    await act(async () => {
      styleSelect.value = 'design:user.theme-1'
      styleSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(
      (latestWidgets[0] as unknown as { config: { design_id?: string } }).config.design_id,
    ).toBe('user.theme-1')
    expect(styleSelect.value).toBe('design:user.theme-1')

    // Undo after Save/Apply immediately reverts back to the prior state cleanly
    await act(async () => findButton(host, /^Undo/).click())
    expect(styleSelect.value).toBe('custom')
    await act(async () => findButton(host, /^Undo/).click())
    expect(
      (latestWidgets[0] as Extract<Widget, { kind: 'goal' }>).config.style?.accent,
    ).toBeUndefined()

    // Preview motion stays disabled while Enter=none and Exit=none, then wires through once enabled
    const motionToggle = [
      ...inspector.querySelectorAll<HTMLButtonElement>('button[aria-expanded]'),
    ].find((b) => b.textContent?.trim() === 'Motion')!
    await act(async () => motionToggle.click())
    const previewMotionBtn = findButton(inspector, 'Preview motion')
    expect(previewMotionBtn.disabled).toBe(true)
    const enterLabel = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent === 'Enter',
    )!
    const enterSelect = inspector.querySelector<HTMLSelectElement>(
      `#${enterLabel.getAttribute('for')!}`,
    )!
    await act(async () => {
      enterSelect.value = 'fade'
      enterSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(previewMotionBtn.disabled).toBe(false)
    await act(async () => previewMotionBtn.click())
    const previewNode = host.querySelector<HTMLElement>('[data-overlay-preview]')!
    expect(previewNode.getAttribute('data-motion-preview-id')).toBe('g1')
    expect(previewNode.getAttribute('data-motion-preview-seq')).toBe('1')

    // Locked widget is read-only on Style tab
    const labelBtn = host.querySelector<HTMLElement>('[role="button"][aria-label^="Label widget"]')!
    await act(async () => {
      labelBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    expect(inspector.textContent).toContain('This layer is locked')
    expect(findButton(inspector, 'Reset').disabled).toBe(true)
    expect(findButton(inspector, 'Apply to all').disabled).toBe(true)
    expect(findButton(inspector, 'Save as my theme').disabled).toBe(true)
  })

  it('supports resizing desktop Inspector via pointer drag and keyboard Arrows with localStorage persistence, and hides separator in mobile drawer', async () => {
    setViewportWidth(1440)
    window.localStorage.setItem('ferrocast.stage.inspectorWidth', '340')
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))

    const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
    expect(inspector.className).toContain('overflow-y-auto')
    expect(inspector.className).toContain('fc-scroll')
    expect(inspector.querySelector('[class*="overflow-y-auto"]')).toBeNull()
    const handle = inspector.querySelector<HTMLElement>(
      '[role="separator"][aria-label="Resize inspector"]',
    )!
    expect(handle).toBeTruthy()
    expect(handle.getAttribute('aria-orientation')).toBe('vertical')
    expect(handle.getAttribute('aria-valuemin')).toBe('280')
    expect(handle.getAttribute('aria-valuemax')).toBe('560')
    expect(handle.getAttribute('aria-valuenow')).toBe('340')
    expect(inspector.style.width).toBe('340px')

    // Keyboard ArrowLeft widens inspector, ArrowRight narrows, End clamps to 560, Home clamps to 280
    await act(async () => {
      handle.focus()
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('356')
    expect(inspector.style.width).toBe('356px')
    expect(window.localStorage.getItem('ferrocast.stage.inspectorWidth')).toBe('356')

    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('560')
    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    expect(handle.getAttribute('aria-valuenow')).toBe('280')

    // Pointer drag left widens (dx = -100 -> +100 width -> 380px) and ignores non-active pointerIds
    await act(async () => {
      handle.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: 1100 }),
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, pointerId: 2, clientX: 900 }),
      )
      window.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 2, clientX: 900 }),
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: 1000 }),
      )
      window.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: 1000 }),
      )
    })
    expect(handle.className).toContain('touch-none')
    expect(handle.getAttribute('aria-valuenow')).toBe('380')
    expect(inspector.style.width).toBe('380px')
    expect(window.localStorage.getItem('ferrocast.stage.inspectorWidth')).toBe('380')

    // Compact mobile viewport drawer omits resize separator handle
    setViewportWidth(375)
    await act(async () => root?.unmount())
    root = createRoot(host)
    await act(async () => root!.render(<Harness />))
    await act(async () => findButton(host, /^Inspector$/).click())
    const drawer = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Inspector"]',
    )!
    expect(drawer).toBeTruthy()
    expect(drawer.querySelector('[role="separator"][aria-label="Resize inspector"]')).toBeNull()
    window.localStorage.clear()
  })

  it('clamps stored and resized Inspector width to workspaceWidth - 360 - left panel (min 280)', async () => {
    let mockRowWidth = 756
    let mockDockWidth = 240
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        let width = 0
        if (this.getAttribute('aria-label') === 'Layers dock') width = mockDockWidth
        else if (
          this.querySelector(':scope > aside[aria-label="Inspector"]') &&
          this.querySelector(':scope > aside[aria-label="Layers dock"]')
        ) {
          width = mockRowWidth
        }
        return {
          width,
          height: 600,
          top: 0,
          left: 0,
          right: width,
          bottom: 600,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect
      })
    const cwSpy = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (
          this.querySelector(':scope > aside[aria-label="Inspector"]') &&
          this.querySelector(':scope > aside[aria-label="Layers dock"]')
        ) {
          return mockRowWidth
        }
        return 0
      })

    try {
      // Stored 560px clamps on load at 1024px unfolded workspace (756 - 360 - (240 + 24) = 132 -> min 280)
      setViewportWidth(1024)
      window.localStorage.setItem('ferrocast.stage.inspectorWidth', '560')
      const { host, Harness } = renderStageHarness()
      await act(async () => root!.render(<Harness />))

      const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
      const handle = inspector.querySelector<HTMLElement>(
        '[role="separator"][aria-label="Resize inspector"]',
      )!
      expect(handle.getAttribute('aria-valuemax')).toBe('280')
      expect(handle.getAttribute('aria-valuenow')).toBe('280')
      expect(inspector.style.width).toBe('280px')

      // Widen window to 1500px workspace (1500 - 360 - (256 + 24) = 860 -> capped at 560) and press End
      mockRowWidth = 1500
      mockDockWidth = 256
      setViewportWidth(1500)
      await act(async () => {
        window.dispatchEvent(new Event('resize'))
      })
      expect(handle.getAttribute('aria-valuemax')).toBe('560')
      await act(async () => {
        handle.focus()
        handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
      })
      expect(handle.getAttribute('aria-valuenow')).toBe('560')
      expect(inspector.style.width).toBe('560px')

      // Shrink window back to 1200px (1200 - 360 - (256 + 24) = 560 -> 560) then 1100px (1100 - 360 - 280 = 460)
      mockRowWidth = 1100
      setViewportWidth(1100)
      await act(async () => {
        window.dispatchEvent(new Event('resize'))
      })
      expect(handle.getAttribute('aria-valuemax')).toBe('460')
      expect(handle.getAttribute('aria-valuenow')).toBe('460')
      expect(inspector.style.width).toBe('460px')

      // Shrink to 1024px unfolded -> re-clamps down to 280
      mockRowWidth = 756
      mockDockWidth = 240
      setViewportWidth(1024)
      await act(async () => {
        window.dispatchEvent(new Event('resize'))
      })
      expect(handle.getAttribute('aria-valuemax')).toBe('280')
      expect(handle.getAttribute('aria-valuenow')).toBe('280')
      expect(inspector.style.width).toBe('280px')
    } finally {
      rectSpy.mockRestore()
      cwSpy.mockRestore()
      window.localStorage.clear()
    }
  })

  it('auto-clears testAlert after duration + exit so Alerts placeholder reappears and re-triggering restarts the timer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      const { host, Harness } = renderStageHarness()
      await act(async () => root!.render(<Harness />))

      expect(host.textContent).toContain('Alerts appear here')
      const previewEl = () => host.querySelector<HTMLElement>('[data-overlay-preview]')!
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('')

      await act(async () => findButton(host, 'Test').click())
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('1')
      expect(host.textContent).not.toContain('Alerts appear here')

      // Still active before alert duration finishes (~7000ms); triggering Test again restarts timer
      await act(async () => {
        vi.advanceTimersByTime(6900)
      })
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('1')

      await act(async () => findButton(host, 'Test').click())
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('2')

      // Advance past original timer (~7150ms total would have expired first): second alert still active
      await act(async () => {
        vi.advanceTimersByTime(6900)
      })
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('2')

      // Advance past second alert's full duration + gap + exit buffer (6900 + 250 + 7150 = 14300..14400)
      await act(async () => {
        vi.advanceTimersByTime(650)
      })
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('')
      expect(host.textContent).toContain('Alerts appear here')
    } finally {
      vi.useRealTimers()
    }
  })

  it('accumulates testAlert end time on rapid double-click Test and resets queue when Preview toggles off', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    try {
      const { host, Harness } = renderStageHarness()
      await act(async () => root!.render(<Harness />))
      const previewEl = () => host.querySelector<HTMLElement>('[data-overlay-preview]')!

      // Rapid double-click at t=0 and t=50ms: two 7000ms alerts + 250ms gap run until ~14250ms (+150ms buffer = 14400ms)
      await act(async () => findButton(host, 'Test').click())
      await act(async () => {
        vi.advanceTimersByTime(50)
      })
      await act(async () => findButton(host, 'Test').click())
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('2')

      // At t=7300ms (past a single-alert 7150ms timer), queued 2nd alert is still playing
      await act(async () => {
        vi.advanceTimersByTime(7250)
      })
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('2')
      expect(host.textContent).not.toContain('Alerts appear here')

      // Still active while 2nd alert finishes at ~14250ms
      await act(async () => {
        vi.advanceTimersByTime(6900)
      })
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('2')

      // Clears after accumulated end + exit buffer (t=14450ms)
      await act(async () => {
        vi.advanceTimersByTime(250)
      })
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('')
      expect(host.textContent).toContain('Alerts appear here')

      // Toggling Preview off while queued clears accumulated end time for the next Test click
      await act(async () => findButton(host, 'Test').click())
      await act(async () => findButton(host, 'Test').click())
      await act(async () => findButton(host, 'Preview').click())
      expect(host.querySelector('[data-overlay-preview]')).toBeNull()
      await act(async () => findButton(host, 'Preview').click())
      await act(async () => findButton(host, 'Test').click())
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('5')
      await act(async () => {
        vi.advanceTimersByTime(7200)
      })
      expect(previewEl().getAttribute('data-test-alert-key')).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('uses high-contrast semantic soft fills for Saved/Unsaved pills and accessible Arc accents on active toggles and zoom menu', async () => {
    const { host } = renderStageHarness()
    await act(async () =>
      root!.render(
        <StageEditor
          overlay={makeOverlay()}
          dirty={false}
          saving={false}
          saveError={null}
          canUndo={false}
          canRedo={false}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onSave={vi.fn()}
          onDiscard={vi.fn()}
          onWidgets={vi.fn()}
          brandLocked={false}
          state={sampleState}
          themes={[{ id: 'molten', name: 'Molten', description: '', pro: false }]}
          goals={[]}
          media={[]}
          onGoalCreated={vi.fn()}
          usesObs={true}
          addingToObs={false}
          onAddToObs={vi.fn()}
          onAddToStudio={vi.fn()}
        />,
      ),
    )

    const statusBar = host.querySelector<HTMLElement>('[data-testid="overlay-status-bar"]')!
    const savedPill = [...statusBar.querySelectorAll<HTMLElement>('[role="status"]')].find((el) =>
      el.textContent?.includes('Saved'),
    )!
    expect(savedPill.className).toContain('bg-ok-soft')
    expect(savedPill.className).toContain('text-ok')
    expect(savedPill.className).not.toContain('bg-inset')

    const bottomBar = host.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')!
    const gridBtn = findButton(bottomBar, 'Grid')
    expect(gridBtn.getAttribute('aria-pressed')).toBe('true')
    expect(gridBtn.className).toContain('bg-accent-soft')

    const zoomTrigger = findButton(bottomBar, /^Zoom presets/)
    await act(async () => zoomTrigger.click())
    const zoomMenu = document.body.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Zoom presets"]',
    )!
    const fitOpt = findMenuItem(zoomMenu, 'Fit')
    expect(fitOpt.getAttribute('aria-checked')).toBe('true')
    expect(fitOpt.className).toContain('bg-accent-soft')
    await act(async () => {
      zoomMenu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    // Re-render dirty=true -> Unsaved pill uses bg-warn-soft + text-warn
    await act(async () =>
      root!.render(
        <StageEditor
          overlay={makeOverlay()}
          dirty={true}
          saving={false}
          saveError={null}
          canUndo={false}
          canRedo={false}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onSave={vi.fn()}
          onDiscard={vi.fn()}
          onWidgets={vi.fn()}
          brandLocked={false}
          state={sampleState}
          themes={[{ id: 'molten', name: 'Molten', description: '', pro: false }]}
          goals={[]}
          media={[]}
          onGoalCreated={vi.fn()}
          usesObs={true}
          addingToObs={false}
          onAddToObs={vi.fn()}
          onAddToStudio={vi.fn()}
        />,
      ),
    )
    const unsavedPill = [...statusBar.querySelectorAll<HTMLElement>('[role="status"]')].find((el) =>
      el.textContent?.includes('Unsaved'),
    )!
    expect(unsavedPill.className).toContain('bg-warn-soft')
    expect(unsavedPill.className).toContain('text-warn')
    expect(unsavedPill.className).not.toContain('bg-inset')
  })

  it('separates bottom-bar InfoTips with distinct icons and wraps long saveError messages without truncation', async () => {
    const { host } = renderStageHarness()
    const longErr =
      'Could not save changes because the local engine timed out waiting for overlay reload acknowledgement.'
    await act(async () =>
      root!.render(
        <StageEditor
          overlay={makeOverlay()}
          dirty={true}
          saving={false}
          saveError={longErr}
          canUndo={false}
          canRedo={false}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onSave={vi.fn()}
          onDiscard={vi.fn()}
          onWidgets={vi.fn()}
          brandLocked={false}
          state={sampleState}
          themes={[{ id: 'molten', name: 'Molten', description: '', pro: false }]}
          goals={[]}
          media={[]}
          onGoalCreated={vi.fn()}
          usesObs={true}
          addingToObs={false}
          onAddToObs={vi.fn()}
          onAddToStudio={vi.fn()}
        />,
      ),
    )

    const alertsGroup = host.querySelector<HTMLElement>(
      '[role="group"][aria-label="Alert preview and stream actions"]',
    )!
    const aboutBtn = findButton(alertsGroup, 'About editor vs live broadcast')
    expect(aboutBtn).toBeTruthy()
    expect(alertsGroup.querySelector('button[aria-label="Stage keyboard shortcuts"]')).toBeNull()

    const shortcutsBtn = findButton(host, 'Stage keyboard shortcuts')
    expect(shortcutsBtn).toBeTruthy()
    expect(shortcutsBtn.innerHTML).not.toBe(aboutBtn.innerHTML)

    const statusBar = host.querySelector<HTMLElement>('[data-testid="overlay-status-bar"]')!
    const errAlert = statusBar.querySelector<HTMLElement>('[role="alert"]')!
    expect(errAlert.textContent).toBe(longErr)
    expect(errAlert.className).not.toContain('truncate')
    expect(errAlert.className).toContain('min-w-0')
    expect(errAlert.className).toContain('max-w-full')
    expect(errAlert.className).toContain('[overflow-wrap:anywhere]')
    expect(errAlert.className).not.toContain('break-words')
  })

  it('uses Option A single-row 48px desktop bar with 1px dividers, wraps below 1024px without clipping, and invokes Undo/Redo', async () => {
    const onUndo = vi.fn()
    const onRedo = vi.fn()
    const { host } = renderStageHarness()
    await act(async () =>
      root!.render(
        <StageEditor
          overlay={makeOverlay()}
          dirty={false}
          saving={false}
          saveError={null}
          canUndo={true}
          canRedo={true}
          onUndo={onUndo}
          onRedo={onRedo}
          onSave={vi.fn()}
          onDiscard={vi.fn()}
          onWidgets={vi.fn()}
          brandLocked={false}
          state={sampleState}
          themes={[{ id: 'molten', name: 'Molten', description: '', pro: false }]}
          goals={[]}
          media={[]}
          onGoalCreated={vi.fn()}
          usesObs={true}
          addingToObs={false}
          onAddToObs={vi.fn()}
          onAddToStudio={vi.fn()}
        />,
      ),
    )

    const bottomBar = host.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')!
    expect(bottomBar.dataset.density).toBe('full')
    expect(bottomBar.className).toContain('h-12')
    expect(bottomBar.className).toContain('flex-nowrap')
    expect(bottomBar.className).not.toContain('@[')
    expect(bottomBar.innerHTML).not.toContain('overflow-x-auto')

    await act(async () => findButton(bottomBar, 'Undo').click())
    await act(async () => findButton(bottomBar, 'Redo').click())
    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(onRedo).toHaveBeenCalledTimes(1)
  })

  it('self-measures full/compact/stacked density with hysteresis, re-measures on label changes, and syncs TopBar Shortcuts & help via context without viewport sm:', async () => {
    let containerWidth = 1000
    const fullWidth = 910
    let compactWidth = 680
    const roCallbacks: ResizeObserverCallback[] = []

    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      private cb: ResizeObserverCallback
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb
        roCallbacks.push(cb)
      }
      observe() {}
      unobserve() {}
      disconnect() {
        const idx = roCallbacks.indexOf(this.cb)
        if (idx >= 0) roCallbacks.splice(idx, 1)
      }
    }

    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        const measure = this.getAttribute('data-measure-density')
        let width = 0
        if (measure === 'full') width = fullWidth
        else if (measure === 'compact') width = compactWidth
        else if (
          this.parentElement?.classList.contains('fc-overlay-workspace') &&
          this.querySelector(':scope > [data-testid="stage-bottom-bar"]')
        ) {
          width = containerWidth
        }
        return {
          width,
          height: 48,
          top: 0,
          left: 0,
          right: width,
          bottom: 48,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect
      })

    try {
      // Viewport is 700px (viewport sm: IS true), yet container measurement drives density!
      setViewportWidth(700)
      const { host, Harness } = renderStageHarness()
      await act(async () => root!.render(<Harness />))

      const bar = () => host.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')!
      expect(bar().dataset.density).toBe('full')
      expect(findButton(bar(), /^Send to stream/)).toBeTruthy()
      expect(findButton(host, 'Stage keyboard shortcuts')).toBeTruthy()
      expect(host.querySelector('button[aria-label="More scene actions"]')).toBeNull()

      const triggerResize = async (nextW: number) => {
        containerWidth = nextW
        await act(async () => {
          for (const cb of [...roCallbacks]) cb([], {} as ResizeObserver)
          await new Promise((r) => requestAnimationFrame(() => r(undefined)))
        })
      }

      // Shrink below fullWidth + 4 (914): immediately drops to 'compact' (icon-only toggles, 'Send')
      await triggerResize(905)
      expect(bar().dataset.density).toBe('compact')
      expect(findButton(bar(), /^Send\d*$/).textContent?.trim()).toBe('Send1')
      expect(bar().querySelector('button[aria-label="Preview"] span')).toBeNull()
      expect(findButton(host, 'Stage keyboard shortcuts')).toBeTruthy()
      expect(host.querySelector('button[aria-label="More scene actions"]')).toBeNull()

      // Hysteresis (+8px): growing to 921 (914 <= 921 < 922) stays 'compact' without flicker
      await triggerResize(921)
      expect(bar().dataset.density).toBe('compact')

      // Crossing 914 + 8 = 922 upgrades back to 'full'
      await triggerResize(922)
      expect(bar().dataset.density).toBe('full')

      // Shrink below compactWidth + 4 (684): drops to 'stacked' -> TopBar exposes ... menu + Shortcuts & help even at viewport 700px
      await triggerResize(670)
      expect(bar().dataset.density).toBe('stacked')
      expect(findButton(bar(), 'View')).toBeTruthy()
      expect(host.querySelector('button[aria-label="Stage keyboard shortcuts"]')).toBeNull()
      const moreBtn = findButton(host, 'More scene actions')
      await act(async () => moreBtn.click())
      const overflowMenu = document.body.querySelector<HTMLElement>(
        '[role="menu"][aria-label="Scene overflow menu"]',
      )!
      expect(findMenuItem(overflowMenu, 'Shortcuts & help')).toBeTruthy()
      await act(async () => {
        overflowMenu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })

      // Hysteresis (+8px): growing to 691 (< 692) stays 'stacked'
      await triggerResize(691)
      expect(bar().dataset.density).toBe('stacked')

      // Growing to 692 (>= 684 + 8) upgrades to 'compact' and restores keyboard icon in bar
      await triggerResize(692)
      expect(bar().dataset.density).toBe('compact')
      expect(findButton(host, 'Stage keyboard shortcuts')).toBeTruthy()
      expect(host.querySelector('button[aria-label="More scene actions"]')).toBeNull()

      // Label-change re-measurement: picking a longer alert event bumps compactWidth above 692 -> drops to 'stacked'
      compactWidth = 696
      await pickMenuOption(
        findButton(bar(), /^Select alert event/),
        'Alert event types',
        'Channel points',
      )
      expect(bar().dataset.density).toBe('stacked')
      expect(findButton(host, 'More scene actions')).toBeTruthy()

      // Keyboard focus inside toolbar is preserved across stacked <-> compact transitions, without moving outside focus
      findButton(bar(), 'Zoom in').focus()
      expect(document.activeElement).toBe(findButton(bar(), 'Zoom in'))
      compactWidth = 680
      await triggerResize(720)
      expect(bar().dataset.density).toBe('compact')
      expect(document.activeElement).toBe(findButton(bar(), 'Zoom in'))
      await triggerResize(660)
      expect(bar().dataset.density).toBe('stacked')
      expect(document.activeElement).toBe(findButton(bar(), 'Zoom in'))

      // Focus outside toolbar stays outside across transitions
      const backLink = host.querySelector<HTMLAnchorElement>('a[aria-label="Back to overlays"]')!
      backLink.focus()
      await triggerResize(720)
      expect(bar().dataset.density).toBe('compact')
      expect(document.activeElement).toBe(backLink)
    } finally {
      rectSpy.mockRestore()
    }
  }, 15_000)

  it('supports ArrowDown/ArrowUp/Home/End/Tab/Escape keyboard navigation across StagePopoverMenu and Scene overflow menu', async () => {
    const { host, Harness } = renderStageHarness()
    await act(async () => root!.render(<Harness />))

    // Open Backdrop menu via ArrowDown from trigger -> focuses checked item, wraps on ArrowUp/ArrowDown, Home/End, Tab restores trigger
    const backdropBtn = findButton(host, /^Backdrop:/)
    await act(async () => {
      backdropBtn.focus()
      backdropBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    const backdropMenu = document.body.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Canvas backdrop"]',
    )!
    expect(backdropMenu).toBeTruthy()
    const bdItems = [...backdropMenu.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')]
    expect(document.activeElement).toBe(bdItems[0])

    await act(async () => {
      bdItems[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    expect(document.activeElement).toBe(bdItems[bdItems.length - 1])

    await act(async () => {
      bdItems[bdItems.length - 1]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(bdItems[0])

    await act(async () => {
      bdItems[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(document.activeElement).toBe(bdItems[bdItems.length - 1])

    await act(async () => {
      bdItems[bdItems.length - 1]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(bdItems[0])

    await act(async () => {
      bdItems[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    })
    expect(document.body.querySelector('[role="menu"][aria-label="Canvas backdrop"]')).toBeNull()
    expect(document.activeElement).toBe(backdropBtn)

    // Zoom menu ArrowUp opens directly to last preset (200%)
    const zoomBtn = findButton(host, /^Zoom presets/)
    await act(async () => {
      zoomBtn.focus()
      zoomBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    })
    const zoomMenu = document.body.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Zoom presets"]',
    )!
    const zoomItems = [...zoomMenu.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')]
    expect(document.activeElement).toBe(zoomItems[zoomItems.length - 1])
    await act(async () => {
      zoomMenu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.activeElement).toBe(zoomBtn)

    // Event menu ArrowDown/End/Home navigation
    const eventBtn = findButton(host, /^Select alert event/)
    await act(async () => {
      eventBtn.focus()
      eventBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    const eventMenu = document.body.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Alert event types"]',
    )!
    const evItems = [...eventMenu.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')]
    expect(document.activeElement).toBe(evItems[0])
    await act(async () => {
      evItems[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(document.activeElement).toBe(evItems[evItems.length - 1])
    await act(async () => {
      evItems[evItems.length - 1]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(eventBtn)
  })

  it('keeps mobile 375px header focus order aligned with visual rows and exposes Shortcuts & help from overflow menu', async () => {
    setViewportWidth(375)
    const { host } = renderStageHarness()
    await act(async () =>
      root!.render(
        <StageEditor
          overlay={makeOverlay()}
          dirty={true}
          saving={false}
          saveError={null}
          canUndo={false}
          canRedo={false}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onSave={vi.fn()}
          onDiscard={vi.fn()}
          onWidgets={vi.fn()}
          brandLocked={false}
          state={sampleState}
          themes={[{ id: 'molten', name: 'Molten', description: '', pro: false }]}
          goals={[]}
          media={[]}
          onGoalCreated={vi.fn()}
          usesObs={true}
          addingToObs={false}
          onAddToObs={vi.fn()}
          onAddToStudio={vi.fn()}
        />,
      ),
    )

    const header = host.querySelector('header')!
    const statusBar = header.querySelector<HTMLElement>('[data-testid="overlay-status-bar"]')!
    expect(statusBar.textContent).toContain('Unsaved')
    expect(statusBar.querySelector('[role="status"]')?.textContent).toBe('Unsaved')

    // DOM focusables in header match visual order: Back -> Save -> More -> Add to OBS -> Layers -> Inspector
    const headerFocusables = [...header.querySelectorAll<HTMLElement>('a, button')].map(
      (el) => el.getAttribute('aria-label') || el.textContent?.trim(),
    )
    expect(headerFocusables).toEqual([
      'Back to overlays',
      'Save',
      'More scene actions',
      'Add to OBS',
      'Layers',
      'Inspector',
    ])

    // Mobile overflow menu keyboard paths + Shortcuts & help dialog
    const moreBtn = findButton(host, 'More scene actions')
    await act(async () => {
      moreBtn.focus()
      moreBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    const menu = document.body.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Scene overflow menu"]',
    )!
    const items = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      'Stream URL',
      'Shortcuts & help',
      'Discard',
    ])
    expect(document.activeElement).toBe(items[0])
    await act(async () => {
      items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(document.activeElement).toBe(items[1])
    await act(async () => {
      items[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(document.activeElement).toBe(items[2])
    await act(async () => {
      items[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    expect(document.activeElement).toBe(items[0])
    await act(async () => {
      items[1]!.click()
    })

    const helpDialog = document.body.querySelector<HTMLDialogElement>(
      'dialog[aria-label="Shortcuts & help"][open]',
    )!
    expect(helpDialog).toBeTruthy()
    expect(helpDialog.textContent).toContain('Stage keyboard shortcuts')
    expect(helpDialog.textContent).toContain('Editor preview vs live stream')
    await act(async () => {
      findButton(helpDialog, 'Close').click()
    })
    expect(document.body.querySelector('dialog[aria-label="Shortcuts & help"][open]')).toBeNull()
  })

  it('opens mobile View sheet with Preview/Grid/Snap switches and 4 backdrop swatches, traps Tab, closes on Escape/Close, and opens mobile overflow menu Stream URL', async () => {
    setViewportWidth(375)
    window.localStorage.clear()
    const onDiscard = vi.fn()
    const { host } = renderStageHarness()
    await act(async () =>
      root!.render(
        <>
          <StageEditor
            overlay={makeOverlay()}
            dirty={true}
            saving={false}
            saveError={null}
            canUndo={false}
            canRedo={false}
            onUndo={vi.fn()}
            onRedo={vi.fn()}
            onSave={vi.fn()}
            onDiscard={onDiscard}
            onWidgets={vi.fn()}
            brandLocked={false}
            state={sampleState}
            themes={[{ id: 'molten', name: 'Molten', description: '', pro: false }]}
            goals={[]}
            media={[]}
            onGoalCreated={vi.fn()}
            usesObs={true}
            addingToObs={false}
            onAddToObs={vi.fn()}
            onAddToStudio={vi.fn()}
          />
          <Toaster />
        </>,
      ),
    )

    // Mobile overflow menu shows Stream URL, Discard, and canvas size
    const moreBtn = findButton(host, 'More scene actions')
    await act(async () => moreBtn.click())
    const overflowMenu = document.body.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Scene overflow menu"]',
    )!
    expect(overflowMenu).toBeTruthy()
    expect(overflowMenu.textContent).toContain('1920 × 1080')
    await act(async () => findMenuItem(overflowMenu, 'Stream URL').click())

    const urlDialog = document.body.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Stream browser source URL"]',
    )!
    expect(urlDialog).toBeTruthy()
    expect(urlDialog.textContent).toContain('Overlay browser source URL')
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(
      document.body.querySelector('[role="dialog"][aria-label="Stream browser source URL"]'),
    ).toBeNull()

    // Reopen overflow menu and trigger Discard
    await act(async () => moreBtn.click())
    const overflowMenu2 = document.body.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Scene overflow menu"]',
    )!
    await act(async () => findMenuItem(overflowMenu2, 'Discard').click())
    expect(onDiscard).toHaveBeenCalledTimes(1)

    // Open mobile View bottom sheet
    const viewBtn = findButton(host, 'View')
    await act(async () => viewBtn.focus())
    await act(async () => viewBtn.click())

    const sheetDialog = document.body.querySelector<HTMLDialogElement>(
      'dialog[aria-label="View"][open]',
    )!
    expect(sheetDialog).toBeTruthy()

    const switches = [...sheetDialog.querySelectorAll<HTMLButtonElement>('[role="switch"]')]
    expect(switches).toHaveLength(3)
    const gridSwitch = switches.find((s) => s.textContent?.includes('Grid'))!
    expect(gridSwitch.getAttribute('aria-checked')).toBe('true')
    await act(async () => gridSwitch.click())
    expect(gridSwitch.getAttribute('aria-checked')).toBe('false')

    const radios = [...sheetDialog.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    expect(radios).toHaveLength(4)
    const darkCard = radios.find((r) => r.textContent?.includes('Dark night'))!
    const checkerCard = radios.find((r) => r.textContent?.includes('Checker'))!
    await act(async () => darkCard.click())
    expect(darkCard.getAttribute('aria-checked')).toBe('true')
    expect(darkCard.tabIndex).toBe(0)
    expect(checkerCard.tabIndex).toBe(-1)
    expect(host.querySelector<HTMLElement>('[data-canvas-surface]')?.dataset.canvasBackdrop).toBe(
      'dark',
    )

    // Arrow keys move focus and selection across the backdrop radio group
    await act(async () => {
      darkCard.focus()
      darkCard.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(document.activeElement).toBe(checkerCard)
    expect(checkerCard.getAttribute('aria-checked')).toBe('true')
    expect(checkerCard.tabIndex).toBe(0)
    expect(darkCard.tabIndex).toBe(-1)
    await act(async () => {
      checkerCard.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })
    expect(document.activeElement).toBe(darkCard)
    expect(darkCard.getAttribute('aria-checked')).toBe('true')

    // Tab wraps within the sheet (checked roving backdrop card -> Close button, Shift+Tab back)
    const closeBtn = findButton(sheetDialog, 'Close View sheet')
    await act(async () => {
      darkCard.focus()
      darkCard.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    })
    expect(document.activeElement).toBe(closeBtn)
    await act(async () => {
      closeBtn.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }),
      )
    })
    expect(document.activeElement).toBe(darkCard)

    // Escape closes View sheet and restores focus to View button
    await act(async () => {
      closeBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('dialog[aria-label="View"][open]')).toBeNull()
    expect(document.activeElement).toBe(viewBtn)

    // Reopen and close via Close button
    await act(async () => viewBtn.click())
    const reopened = document.body.querySelector<HTMLDialogElement>(
      'dialog[aria-label="View"][open]',
    )!
    await act(async () => findButton(reopened, 'Close View sheet').click())
    expect(document.body.querySelector('dialog[aria-label="View"][open]')).toBeNull()
    window.localStorage.clear()
  })

  it('adds Code tab on widgets/layers except alerts, edits custom CSS, hides on locked brand mark, and enforces remote read-only', async () => {
    const ov = makeOverlay([
      {
        id: 'al-1',
        kind: 'alerts',
        x: 40,
        y: 40,
        w: 400,
        h: 200,
        config: { theme: 'molten', rule_ids: null },
      },
      {
        id: 'txt-1',
        kind: 'layer',
        x: 40,
        y: 260,
        w: 320,
        h: 100,
        config: { type: 'text', text: 'Live Now', color: '#ffffff' },
      },
      {
        id: 'mark-1',
        kind: 'layer',
        x: 20,
        y: 20,
        w: 40,
        h: 40,
        config: { type: 'brand', variant: 'mark', color: '#ffa424' },
      },
    ])
    ov.design = { id: 'builtin.molten', scene: 'main', branded: true, follows: false }
    const h = renderStageHarness({ initialOverlay: ov, brandLocked: true })
    await act(async () => root!.render(<h.Harness />))
    await flush()

    const inspector = h.host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!

    // Primary alerts widget does not expose Code tab so alert sound/TTS playback cannot be bypassed
    const alertsBox = h.host.querySelector<HTMLElement>('[data-widget-id="al-1"]')!
    await act(async () => {
      alertsBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    expect(inspector.querySelectorAll('[role="tab"]')).toHaveLength(0)

    // Non-styleable text layer shows Layout | Code tabs
    const textBox = h.host.querySelector<HTMLElement>('[data-widget-id="txt-1"]')!
    await act(async () => {
      textBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    const textTabs = [...inspector.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    expect(textTabs.map((t) => t.textContent?.trim())).toEqual(['Layout', 'Code'])

    await act(async () => textTabs[1]!.click())
    expect(inspector.textContent).toContain('No scripts')
    const enableSwitch = inspector.querySelector<HTMLButtonElement>('[role="switch"]')!
    await act(async () => enableSwitch.click())
    expect(enableSwitch.getAttribute('aria-checked')).toBe('true')

    await act(async () =>
      inspector.querySelector<HTMLButtonElement>('[data-code-subtab="css"]')!.click(),
    )
    const cssBox = inspector.querySelector<HTMLTextAreaElement>('textarea')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(cssBox, '.fc-widget-card { border-radius: 24px; }')
      cssBox.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(cssBox.value).toContain('24px')

    // Branded built-in mark keeps no Code tab when brandLocked
    const brandBox = h.host.querySelector<HTMLElement>('[data-widget-id="mark-1"]')!
    await act(async () => {
      brandBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    expect(inspector.querySelectorAll('[role="tab"]')).toHaveLength(0)

    // Phone/remote read-only shows Edit custom code on your PC note with disabled controls
    await act(async () => {
      textBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    await act(async () => {
      useLive.setState({
        remote: {
          mode: 'owner',
          name: 'Pixel 8',
          canEditStyle: false,
          canSwitchScene: true,
          expiresAt: null,
        } as never,
      })
    })
    const tabsRemote = [...inspector.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    await act(async () => tabsRemote[tabsRemote.length - 1]!.click())
    expect(inspector.textContent).toContain('Edit custom code on your PC')
    expect(inspector.querySelector<HTMLButtonElement>('[role="switch"]')?.disabled).toBe(true)
    await flush()
  })
})
