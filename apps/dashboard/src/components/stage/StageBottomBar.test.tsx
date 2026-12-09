import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Overlay } from '@ferrocast/api'
import { StageBottomBar } from './StageBottomBar'
import { StageTopBar } from './StageTopBar'
import { StageBarDensityProvider } from './stage-density'

let root: Root | null = null
const originalInnerWidth = window.innerWidth
const originalMatchMedia = window.matchMedia
const originalResizeObserver = globalThis.ResizeObserver

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  window.matchMedia = ((query: string) => {
    const matches = query.includes('min-width: 640px')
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

function makeOverlay(): Overlay {
  return {
    id: 'ov-bar-test',
    name: 'Main Stream',
    width: 1920,
    height: 1080,
    url: 'http://127.0.0.1:4100/overlay/ov-bar-test',
    updated_at: 1000,
    design: null,
    widgets: [],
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

function setupMeasureMock({
  initialContainerW = 1000,
  initialFullW = 900,
  initialCompactW = 680,
}: {
  initialContainerW?: number
  initialFullW?: number
  initialCompactW?: number
} = {}) {
  let containerW = initialContainerW
  let fullW = initialFullW
  let compactW = initialCompactW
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
      if (measure === 'full') width = fullW
      else if (measure === 'compact') width = compactW
      else if (this.querySelector(':scope > [data-testid="stage-bottom-bar"]')) {
        width = containerW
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

  const resizeTo = async (nextW: number) => {
    containerW = nextW
    await act(async () => {
      for (const cb of [...roCallbacks]) cb([], {} as ResizeObserver)
      await new Promise((r) => requestAnimationFrame(() => r(undefined)))
    })
  }

  return {
    setMeasureWidths: (next: { full?: number; compact?: number }) => {
      if (next.full !== undefined) fullW = next.full
      if (next.compact !== undefined) compactW = next.compact
    },
    resizeTo,
    restore: () => rectSpy.mockRestore(),
  }
}

describe('StageBottomBar & StageTopBar density, measurement, freeze & focus', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    if (typeof HTMLDialogElement !== 'undefined') {
      HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
        this.setAttribute('open', '')
      }
      HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
        this.removeAttribute('open')
      }
    }
    setViewportWidth(1000)
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth })
    window.matchMedia = originalMatchMedia
    globalThis.ResizeObserver = originalResizeObserver
    vi.restoreAllMocks()
  })

  it('uses aria-hidden + inert measuring strips with matching chrome, size-7! icon buttons, and omits srText on empty Clear queue', async () => {
    const mock = setupMeasureMock({
      initialContainerW: 1100,
      initialFullW: 900,
      initialCompactW: 680,
    })
    try {
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)

      function Harness({ queueCount }: { queueCount: number }) {
        return (
          <StageBarDensityProvider>
            <StageBottomBar
              preview={true}
              onTogglePreview={vi.fn()}
              showGrid={true}
              onToggleGrid={vi.fn()}
              snapEnabled={true}
              onToggleSnap={vi.fn()}
              backdrop="mixed"
              onBackdropChange={vi.fn()}
              canUndo={true}
              canRedo={false}
              onUndo={vi.fn()}
              onRedo={vi.fn()}
              zoom="fit"
              zoomPercent={50}
              fitScale={0.5}
              onZoomChange={vi.fn()}
              onZoomStep={vi.fn()}
              testKind="follow"
              onTestKindChange={vi.fn()}
              onTestInEditor={vi.fn()}
              onSendToStream={vi.fn()}
              sendingToStream={false}
              onClearQueue={vi.fn()}
              clearingQueue={false}
              queueCount={queueCount}
            />
          </StageBarDensityProvider>
        )
      }

      await act(async () => root!.render(<Harness queueCount={0} />))

      const fullStrip = host.querySelector<HTMLElement>('[data-measure-density="full"]')!
      const compactStrip = host.querySelector<HTMLElement>('[data-measure-density="compact"]')!
      const hiddenWrap = fullStrip.parentElement!
      expect(hiddenWrap.getAttribute('aria-hidden')).toBe('true')
      expect(hiddenWrap.hasAttribute('inert')).toBe(true)
      expect(hiddenWrap.className).toContain('invisible')
      expect(hiddenWrap.className).toContain('absolute')
      // Measuring strips contain zero <button> elements and zero testids so queries never collide
      expect(hiddenWrap.querySelectorAll('button')).toHaveLength(0)
      expect(hiddenWrap.querySelectorAll('[data-testid]')).toHaveLength(0)
      expect(fullStrip.className).toContain('w-max')
      expect(compactStrip.className).toContain('w-max')

      const bar = host.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')!
      expect(bar.dataset.density).toBe('full')

      // Live single-row Undo/Redo/Clear queue have size-7! matching measuring slots
      const undoBtn = findButton(bar, 'Undo')
      const redoBtn = findButton(bar, 'Redo')
      const clearBtn = findButton(bar, 'Clear queue')
      expect(undoBtn.className).toContain('size-7!')
      expect(redoBtn.className).toContain('size-7!')
      expect(clearBtn.className).toContain('size-7!')

      // Empty Clear queue drops srText (no redundant aria-describedby)
      expect(clearBtn.getAttribute('aria-describedby')).toBeNull()

      // Send button does not double-apply buttonStyle (only one bg-btn / fc-press token chain)
      const sendBtn = findButton(bar, /^Send to stream/)
      expect(sendBtn.className.match(/\bfc-press\b/g)).toHaveLength(1)

      // Queued state attaches Clear queue (2) srText; clearing drops it again
      await act(async () => root!.render(<Harness queueCount={2} />))
      const descId = clearBtn.getAttribute('aria-describedby')
      expect(descId).toBeTruthy()
      expect(document.getElementById(descId!)?.textContent).toBe('Clear queue (2)')

      await act(async () => root!.render(<Harness queueCount={0} />))
      expect(clearBtn.getAttribute('aria-describedby')).toBeNull()
    } finally {
      mock.restore()
    }
  })

  it('re-evaluates font updates without hysteresis stickiness', async () => {
    const listeners = new Map<string, Set<() => void>>()
    const origFonts = document.fonts
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: {
        ready: Promise.resolve(),
        addEventListener: (ev: string, fn: () => void) => {
          const set = listeners.get(ev) ?? new Set()
          set.add(fn)
          listeners.set(ev, set)
        },
        removeEventListener: (ev: string, fn: () => void) => {
          listeners.get(ev)?.delete(fn)
        },
      },
    })

    const mock = setupMeasureMock({
      initialContainerW: 686,
      initialFullW: 920,
      initialCompactW: 690, // 690 + 4 = 694 -> initial pre-font load lands in 'stacked'
    })
    try {
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      await act(async () =>
        root!.render(
          <StageBarDensityProvider>
            <StageBottomBar
              preview={true}
              onTogglePreview={vi.fn()}
              showGrid={true}
              onToggleGrid={vi.fn()}
              snapEnabled={true}
              onToggleSnap={vi.fn()}
              backdrop="mixed"
              onBackdropChange={vi.fn()}
              canUndo={false}
              canRedo={false}
              onUndo={vi.fn()}
              onRedo={vi.fn()}
              zoom="fit"
              zoomPercent={50}
              fitScale={0.5}
              onZoomChange={vi.fn()}
              onZoomStep={vi.fn()}
              testKind="follow"
              onTestKindChange={vi.fn()}
              onTestInEditor={vi.fn()}
              onSendToStream={vi.fn()}
              sendingToStream={false}
              onClearQueue={vi.fn()}
              clearingQueue={false}
              queueCount={0}
            />
          </StageBarDensityProvider>,
        ),
      )

      const bar = host.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')!
      expect(bar.dataset.density).toBe('stacked')

      // Loaded webfonts shrink compact width to 680 -> threshold 684 (<= 686 < 684+8=692):
      // because onFontUpdate skips hysteresis, bar upgrades immediately to 'compact'!
      mock.setMeasureWidths({ compact: 680 })
      await act(async () => {
        for (const fn of listeners.get('loadingdone') ?? []) fn()
      })
      expect(bar.dataset.density).toBe('compact')
    } finally {
      Object.defineProperty(document, 'fonts', { configurable: true, value: origFonts })
      mock.restore()
    }
  })

  it('freezes density changes while StageZoomMenu, StageViewSheet, or an external dialog is open, applies on close, and restores focus cleanly', async () => {
    setViewportWidth(720)
    const mock = setupMeasureMock({
      initialContainerW: 720,
      initialFullW: 900,
      initialCompactW: 680,
    })
    try {
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)

      function TestHarness() {
        const [queueCount, setQueueCount] = useState(0)
        const [extDialogOpen, setExtDialogOpen] = useState(false)
        return (
          <StageBarDensityProvider>
            <button type="button" onClick={() => setQueueCount((q) => (q === 0 ? 1 : 0))}>
              Toggle queue
            </button>
            <button type="button" onClick={() => setExtDialogOpen((o) => !o)}>
              Toggle ext dialog
            </button>
            {extDialogOpen && (
              <div role="dialog" aria-label="External modal">
                modal
              </div>
            )}
            <StageBottomBar
              preview={true}
              onTogglePreview={vi.fn()}
              showGrid={true}
              onToggleGrid={vi.fn()}
              snapEnabled={true}
              onToggleSnap={vi.fn()}
              backdrop="mixed"
              onBackdropChange={vi.fn()}
              canUndo={false}
              canRedo={false}
              onUndo={vi.fn()}
              onRedo={vi.fn()}
              zoom="fit"
              zoomPercent={50}
              fitScale={0.5}
              onZoomChange={vi.fn()}
              onZoomStep={vi.fn()}
              testKind="follow"
              onTestKindChange={vi.fn()}
              onTestInEditor={vi.fn()}
              onSendToStream={vi.fn()}
              sendingToStream={false}
              onClearQueue={vi.fn()}
              clearingQueue={false}
              queueCount={queueCount}
            />
          </StageBarDensityProvider>
        )
      }

      await act(async () => root!.render(<TestHarness />))
      const bar = host.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')!
      expect(bar.dataset.density).toBe('compact')

      // 1. Focus Shortcuts InfoTip in compact -> drop to stacked -> focus stays inside bar (never body)
      const shortcutsBtn = findButton(bar, 'Stage keyboard shortcuts')
      await act(async () => shortcutsBtn.focus())
      expect(document.activeElement).toBe(shortcutsBtn)
      await mock.resizeTo(600)
      expect(bar.dataset.density).toBe('stacked')
      expect(bar.contains(document.activeElement)).toBe(true)
      expect(document.activeElement).not.toBe(document.body)

      // 2. Open StageViewSheet at 600px (stacked), resize to 760px (compact) -> density stays frozen at stacked while sheet is open
      const viewBtn = findButton(bar, 'View')
      await act(async () => viewBtn.focus())
      await act(async () => viewBtn.click())
      const viewDialog = document.body.querySelector<HTMLDialogElement>(
        'dialog[aria-label="View"][open]',
      )!
      expect(viewDialog).toBeTruthy()
      await mock.resizeTo(760)
      expect(bar.dataset.density).toBe('stacked')

      // Close View sheet -> density thaws to compact AND focus transfers cleanly from View -> Preview
      await act(async () => findButton(viewDialog, 'Close View sheet').click())
      expect(bar.dataset.density).toBe('compact')
      expect(document.activeElement).toBe(findButton(bar, 'Preview'))

      // 3. Open StageBackdropMenu in compact, resize to 600px (stacked) -> frozen while open; Escape restores focus and applies stacked -> View button
      const backdropBtn = findButton(bar, /^Backdrop:/)
      await act(async () => backdropBtn.click())
      const backdropMenu = document.body.querySelector<HTMLElement>(
        '[role="menu"][aria-label="Canvas backdrop"]',
      )!
      expect(backdropMenu).toBeTruthy()
      await mock.resizeTo(600)
      expect(bar.dataset.density).toBe('compact')
      await act(async () => {
        backdropMenu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(bar.dataset.density).toBe('stacked')
      expect(document.activeElement).toBe(findButton(bar, 'View'))

      // 4. Resize event while StageZoomMenu is open restores focus to trigger before density evaluates
      await mock.resizeTo(760)
      expect(bar.dataset.density).toBe('compact')
      const zoomBtn = findButton(bar, /^Zoom presets/)
      await act(async () => zoomBtn.click())
      const zoomMenu = document.body.querySelector<HTMLElement>(
        '[role="menu"][aria-label="Zoom presets"]',
      )!
      expect(zoomMenu.contains(document.activeElement)).toBe(true)
      await act(async () => {
        window.dispatchEvent(new Event('resize'))
      })
      expect(document.body.querySelector('[role="menu"][aria-label="Zoom presets"]')).toBeNull()
      expect(document.activeElement).toBe(findButton(bar, /^Zoom presets/))

      // 5. External dialog freezes density changes until it closes
      await act(async () => findButton(host, 'Toggle ext dialog').click())
      await mock.resizeTo(600)
      expect(bar.dataset.density).toBe('compact')
      await act(async () => findButton(host, 'Toggle ext dialog').click())
      expect(bar.dataset.density).toBe('stacked')
    } finally {
      mock.restore()
    }
  })

  it('freezes density while StageTopBar overflow menu, Stream URL popover, or Shortcuts & help dialog is open and transfers focus across showMoreMenu toggles', async () => {
    setViewportWidth(700)
    const mock = setupMeasureMock({
      initialContainerW: 640,
      initialFullW: 900,
      initialCompactW: 680,
    })
    try {
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      const overlay = makeOverlay()

      function TopAndBottomHarness() {
        return (
          <StageBarDensityProvider>
            <StageTopBar
              overlay={overlay}
              dirty={false}
              saving={false}
              saveError={null}
              onSave={vi.fn()}
              onDiscard={vi.fn()}
              usesObs={true}
              addingToObs={false}
              onAddToObs={vi.fn()}
              onAddToStudio={vi.fn()}
              isCompact={true}
              layersOpen={false}
              inspectorOpen={false}
              onToggleLayers={vi.fn()}
              onToggleInspector={vi.fn()}
            />
            <StageBottomBar
              preview={true}
              onTogglePreview={vi.fn()}
              showGrid={true}
              onToggleGrid={vi.fn()}
              snapEnabled={true}
              onToggleSnap={vi.fn()}
              backdrop="mixed"
              onBackdropChange={vi.fn()}
              canUndo={false}
              canRedo={false}
              onUndo={vi.fn()}
              onRedo={vi.fn()}
              zoom="fit"
              zoomPercent={50}
              fitScale={0.5}
              onZoomChange={vi.fn()}
              onZoomStep={vi.fn()}
              testKind="follow"
              onTestKindChange={vi.fn()}
              onTestInEditor={vi.fn()}
              onSendToStream={vi.fn()}
              sendingToStream={false}
              onClearQueue={vi.fn()}
              clearingQueue={false}
              queueCount={0}
            />
          </StageBarDensityProvider>
        )
      }

      await act(async () => root!.render(<TopAndBottomHarness />))
      const header = host.querySelector('header')!
      const bar = host.querySelector<HTMLElement>('[data-testid="stage-bottom-bar"]')!
      expect(bar.dataset.density).toBe('stacked')

      // At >= 640px (!isMobile) stacked, More scene actions omits duplicate Discard / Canvas
      const moreBtn = findButton(header, 'More scene actions')
      await act(async () => moreBtn.click())
      const overflowMenu = document.body.querySelector<HTMLElement>(
        '[role="menu"][aria-label="Scene overflow menu"]',
      )!
      expect(overflowMenu.textContent).not.toContain('Discard')
      expect(overflowMenu.textContent).not.toContain('1920 × 1080')

      // Open Shortcuts & help, resize container to compact width -> stays frozen in stacked; close -> thaws to compact and transfers focus to Stream URL button
      await act(async () => findMenuItem(overflowMenu, 'Shortcuts & help').click())
      const helpDialog = document.body.querySelector<HTMLDialogElement>(
        'dialog[aria-label="Shortcuts & help"][open]',
      )!
      expect(helpDialog).toBeTruthy()
      await mock.resizeTo(760)
      expect(bar.dataset.density).toBe('stacked')
      expect(
        document.body.querySelector('dialog[aria-label="Shortcuts & help"][open]'),
      ).toBeTruthy()

      await act(async () => findButton(helpDialog, 'Close').click())
      expect(bar.dataset.density).toBe('compact')
      const urlBtn = findButton(header, 'Stream URL')
      expect(document.activeElement).toBe(urlBtn)

      // Focusing Stream URL button and dropping back to stacked moves focus to More scene actions (never body)
      await mock.resizeTo(640)
      expect(bar.dataset.density).toBe('stacked')
      expect(document.activeElement).toBe(findButton(header, 'More scene actions'))

      // Open Stream URL from More scene actions -> resize to 760 -> frozen while open -> Escape thaws to compact & lands on Stream URL button
      await act(async () => findButton(header, 'More scene actions').click())
      const menu2 = document.body.querySelector<HTMLElement>(
        '[role="menu"][aria-label="Scene overflow menu"]',
      )!
      await act(async () => findMenuItem(menu2, 'Stream URL').click())
      const urlDialog = document.body.querySelector<HTMLElement>(
        '[role="dialog"][aria-label="Stream browser source URL"]',
      )!
      expect(urlDialog).toBeTruthy()
      await mock.resizeTo(760)
      expect(bar.dataset.density).toBe('stacked')
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(bar.dataset.density).toBe('compact')
      expect(document.activeElement).toBe(findButton(header, 'Stream URL'))
    } finally {
      mock.restore()
    }
  })

  it('constrains unbroken saveError with min-w-0 max-w-full at 375px', async () => {
    setViewportWidth(375)
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const longUnbroken =
      'https://relay.example.invalid/errors/unbroken_token_0123456789abcdef0123456789abcdef'
    await act(async () =>
      root!.render(
        <StageBarDensityProvider>
          <StageTopBar
            overlay={makeOverlay()}
            dirty={true}
            saving={false}
            saveError={longUnbroken}
            onSave={vi.fn()}
            onDiscard={vi.fn()}
            usesObs={true}
            addingToObs={false}
            onAddToObs={vi.fn()}
            onAddToStudio={vi.fn()}
            isCompact={true}
            layersOpen={false}
            inspectorOpen={false}
            onToggleLayers={vi.fn()}
            onToggleInspector={vi.fn()}
          />
        </StageBarDensityProvider>,
      ),
    )

    const statusBar = host.querySelector<HTMLElement>('[data-testid="overlay-status-bar"]')!
    const alertEl = statusBar.querySelector<HTMLElement>('[role="alert"]')!
    expect(statusBar.className).toContain('min-w-0')
    expect(statusBar.className).toContain('max-w-full')
    expect(alertEl.className).toContain('min-w-0')
    expect(alertEl.className).toContain('max-w-full')
    expect(alertEl.className).toContain('[overflow-wrap:anywhere]')
    expect(alertEl.className).not.toContain('break-words')
    expect(alertEl.className).not.toContain('inline-flex')
  })
})
