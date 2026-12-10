import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { CountdownLook, Media, OverlayState, Widget } from '@ferrocast/api'
import { Toaster, currentToasts, dismissToast } from '@ferrocast/ui'
import { useHistory, useUndoKeys } from '../../lib/history'
import { useLive } from '../../lib/store'
import { mp4Bytes } from '../../lib/mp4-test-utils'
import { Canvas, LayoutEditor, containSize } from './LayoutEditor'

let root: Root | null = null
/** The part of the client a preview of a library file needs (every real client has it). */
const mediaUrl = (id: string) => `/api/v1/media/${id}?session=s`

const EMPTY_STATE: OverlayState = {
  goals: [],
  labels: {},
  viewers: { twitch: 0, youtube: 0, kick: 0 },
  events: [],
  chat: [],
  poll: null,
  giveaway: null,
}

describe('LayoutEditor full-canvas Emote wall pointer transparency (Problem 5)', () => {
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
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  it('does not block pointer events over underlying widgets when full-canvas Emote wall is on top', async () => {
    const labelWidget: Widget = {
      id: 'w-label',
      kind: 'label',
      x: 200,
      y: 200,
      w: 360,
      h: 80,
      config: {
        source: 'latest_follower',
        template: 'Latest: {value}',
        theme: 'molten',
      },
    }
    const emoteWall: Widget = {
      id: 'w-emote',
      kind: 'emote_wall',
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      config: {
        theme: 'molten',
        platforms: [],
        max_emotes: 40,
        size: 56,
        lifetime_s: 6,
        physics: 'bounce',
      },
    }
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [labelWidget, emoteWall] }}
          onWidgets={vi.fn()}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={[]}
          onUploaded={vi.fn()}
        />,
      ),
    )

    const emoteBox = host.querySelector<HTMLElement>(
      '[role="button"][aria-label^="Emote wall widget"]',
    )!
    const labelBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Label widget"]')!
    expect(emoteBox).toBeTruthy()
    expect(labelBox).toBeTruthy()
    expect(emoteBox.className).toContain('pointer-events-none')

    await act(async () => {
      labelBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    expect(labelBox.getAttribute('aria-pressed')).toBe('true')
    expect(emoteBox.getAttribute('aria-pressed')).toBe('false')
  })

  it('positions the widget tag above the widget when vertical clearance exists so live text stays uncovered', async () => {
    const labelWidget: Widget = {
      id: 'w-label',
      kind: 'label',
      x: 200,
      y: 400,
      w: 420,
      h: 64,
      config: {
        source: 'latest_follower',
        template: 'Latest: {value}',
        theme: 'molten',
      },
    }
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [labelWidget] }}
          onWidgets={vi.fn()}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={true}
          media={[]}
          onUploaded={vi.fn()}
        />,
      ),
    )

    const labelBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Label widget"]')!
    await act(async () => {
      labelBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    const tag = host.querySelector<HTMLElement>('[data-widget-tag="w-label"]')
    expect(tag).not.toBeNull()
    expect(tag!.className).toContain('bottom-[calc(100%+4px)]')
    expect(tag!.className).not.toContain('top-1')
  })
})

describe('LayoutEditor steady containSize & single inspector scroller (Group A)', () => {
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
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  it('containSize scales 16:9 wide/tall boxes, 9:16 portrait overlays, and guards zero boxes', () => {
    expect(containSize(0, 500, 1920, 1080)).toBeNull()
    expect(containSize(800, 0, 1920, 1080)).toBeNull()
    expect(containSize(-10, 400, 1920, 1080)).toBeNull()

    // Wide box (1200x400) constrains 16:9 by height -> 711x400
    const wide = containSize(1200, 400, 1920, 1080)!
    expect(wide.height).toBe(400)
    expect(wide.width).toBe(Math.floor((1920 * 400) / 1080))
    expect(wide.scale).toBeCloseTo(400 / 1080, 5)

    // Tall narrow box (640x700) constrains 16:9 by width -> 640x360
    const tall = containSize(640, 700, 1920, 1080)!
    expect(tall.width).toBe(640)
    expect(tall.height).toBe(360)
    expect(tall.scale).toBeCloseTo(640 / 1920, 5)

    // Portrait 9:16 overlay (1080x1920) inside 800x600 box constrains by height -> 337x600
    const portrait = containSize(800, 600, 1080, 1920)!
    expect(portrait.height).toBe(600)
    expect(portrait.width).toBe(Math.floor((1080 * 600) / 1920))
    expect(portrait.scale).toBeCloseTo(600 / 1920, 5)
  })

  it('renders fitViewport inspector with single scroller, guarded sticky mini-header, scroll-margin, and reduced-motion Layers jump', async () => {
    const textLayer: Widget = {
      id: 'l-text',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 500,
      h: 100,
      config: { type: 'text', text: 'Hello' },
    }
    const queries: string[] = []
    const origMatchMedia = window.matchMedia
    window.matchMedia = vi.fn((query: string) => {
      queries.push(query)
      return {
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as MediaQueryList
    })

    const origScrollIntoView = Element.prototype.scrollIntoView
    const scrollCalls: ScrollIntoViewOptions[] = []
    Element.prototype.scrollIntoView = vi.fn(function (
      this: Element,
      arg?: boolean | ScrollIntoViewOptions,
    ) {
      if (arg && typeof arg === 'object') scrollCalls.push(arg)
    })

    try {
      useLive.setState({
        conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
      })
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      await act(async () =>
        root!.render(
          <LayoutEditor
            fitViewport
            layout={{ name: 'Main', width: 1920, height: 1080, widgets: [textLayer] }}
            onWidgets={vi.fn()}
            state={EMPTY_STATE}
            themes={[]}
            goals={[]}
            onGoalCreated={vi.fn()}
            preview={false}
            media={[]}
            onUploaded={vi.fn()}
          />,
        ),
      )

      expect(queries).toContain('(min-width: 1024px) and (min-height: 640px)')

      const layerBtn = host.querySelector<HTMLElement>(
        '[role="button"][aria-label^="Text: Hello"]',
      )!
      await act(async () => {
        layerBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      })

      const inspector = host.querySelector('aside.fc-overlay-inspector[aria-label="Inspector"]')!
      expect(inspector).toBeTruthy()
      const nestedScrollers = inspector.querySelectorAll(
        '[class*="overflow-y-auto"], [class*="max-h-72"]',
      )
      expect(nestedScrollers).toHaveLength(0)

      const miniHead = inspector.querySelector('.fc-overlay-inspector-head')
      expect(miniHead).toBeTruthy()
      expect(miniHead!.className).not.toContain('lg:sticky')

      const layersSection = inspector.querySelector(
        'section.fc-overlay-layers[aria-label="Layers"]',
      )
      expect(layersSection).toBeTruthy()
      const layersHeading = layersSection!.querySelector('h2')!

      const jumpBtn = [...inspector.querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Layers (1)'),
      )!
      await act(async () => {
        jumpBtn.click()
      })
      expect(scrollCalls.at(-1)).toEqual({ behavior: 'smooth', block: 'start' })
      expect(document.activeElement).toBe(layersHeading)

      // App reduceMotion preference overrides smooth scrolling.
      document.documentElement.dataset.reduceMotion = 'true'
      await act(async () => {
        jumpBtn.click()
      })
      expect(scrollCalls.at(-1)).toEqual({ behavior: 'auto', block: 'start' })
    } finally {
      delete document.documentElement.dataset.reduceMotion
      Element.prototype.scrollIntoView = origScrollIntoView
      window.matchMedia = origMatchMedia
    }
  })
})

describe('LayoutEditor Backspace/Delete layer removal (Group B)', () => {
  const goalWidget: Widget = {
    id: 'w-goal',
    kind: 'goal',
    x: 100,
    y: 100,
    w: 440,
    h: 112,
    config: { goal_id: 'g1', theme: 'molten' },
  }
  const textLayer: Widget = {
    id: 'l-text',
    kind: 'layer',
    x: 200,
    y: 300,
    w: 600,
    h: 120,
    config: { type: 'text', text: 'Hello stream' },
  }
  const lockedLayer: Widget = {
    id: 'l-locked',
    kind: 'layer',
    x: 300,
    y: 450,
    w: 300,
    h: 80,
    locked: true,
    config: { type: 'shape', shape: 'rect', fill: '#16191e' },
  }
  const brandLayer: Widget = {
    id: 'l-brand',
    kind: 'layer',
    x: 20,
    y: 20,
    w: 64,
    h: 64,
    config: { type: 'brand', variant: 'mark' },
  }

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
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  async function renderEditor(
    widgets: Widget[],
    opts: { readOnly?: boolean; brandLocked?: boolean } = {},
  ) {
    const onWidgets = vi.fn()
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <>
          <LayoutEditor
            layout={{ name: 'Main', width: 1920, height: 1080, widgets }}
            onWidgets={onWidgets}
            state={EMPTY_STATE}
            themes={[]}
            goals={[]}
            onGoalCreated={vi.fn()}
            preview={false}
            media={[]}
            onUploaded={vi.fn()}
            readOnly={opts.readOnly ?? false}
            brandLocked={opts.brandLocked ?? false}
          />
          <Toaster />
        </>,
      ),
    )
    return { host, onWidgets }
  }

  async function selectWidget(host: HTMLElement, ariaPrefix: string) {
    const el = host.querySelector<HTMLElement>(`[role="button"][aria-label^="${ariaPrefix}"]`)!
    expect(el).toBeTruthy()
    await act(async () => {
      el.focus()
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    return el
  }

  function pressKey(target: EventTarget, key: string, init: KeyboardEventInit = {}) {
    const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(ev)
    return ev
  }

  it('Backspace with a canvas layer or widget selected removes it without merge and prevents default', async () => {
    const { host, onWidgets } = await renderEditor([goalWidget, textLayer])
    const goalBtn = await selectWidget(host, 'Goal widget')

    let ev!: KeyboardEvent
    await act(async () => {
      ev = pressKey(goalBtn, 'Backspace')
    })

    expect(ev.defaultPrevented).toBe(true)
    expect(onWidgets).toHaveBeenCalledTimes(1)
    expect(onWidgets.mock.calls[0]?.[0]).toEqual([textLayer])
    expect(onWidgets.mock.calls[0]?.[1]).toBeUndefined()
  })

  it('Delete with a canvas layer selected removes that layer', async () => {
    const { host, onWidgets } = await renderEditor([goalWidget, textLayer])
    const textBtn = await selectWidget(host, 'Text: Hello stream')

    let ev!: KeyboardEvent
    await act(async () => {
      ev = pressKey(textBtn, 'Delete')
    })

    expect(ev.defaultPrevented).toBe(true)
    expect(onWidgets).toHaveBeenCalledWith([goalWidget])
  })

  it('Backspace in the Text field of a selected text layer does not remove the layer or preventDefault', async () => {
    const { host, onWidgets } = await renderEditor([textLayer])
    await selectWidget(host, 'Text: Hello stream')

    const textarea = host.querySelector<HTMLTextAreaElement>('textarea')!
    expect(textarea).toBeTruthy()
    let ev!: KeyboardEvent
    await act(async () => {
      textarea.focus()
      ev = pressKey(textarea, 'Backspace')
    })

    expect(ev.defaultPrevented).toBe(false)
    expect(onWidgets).not.toHaveBeenCalled()
  })

  it('Backspace in a number input or range/select control does not remove the layer', async () => {
    const { host, onWidgets } = await renderEditor([textLayer])
    await selectWidget(host, 'Text: Hello stream')

    const numInput = host.querySelector<HTMLInputElement>('input[type="number"]')!
    expect(numInput).toBeTruthy()
    let numEv!: KeyboardEvent
    await act(async () => {
      numInput.focus()
      numEv = pressKey(numInput, 'Backspace')
    })
    expect(numEv.defaultPrevented).toBe(false)
    expect(onWidgets).not.toHaveBeenCalled()

    const rangeInput = host.querySelector<HTMLInputElement>('input[type="range"]')!
    expect(rangeInput).toBeTruthy()
    let rangeEv!: KeyboardEvent
    await act(async () => {
      rangeInput.focus()
      rangeEv = pressKey(rangeInput, 'Backspace')
    })
    expect(rangeEv.defaultPrevented).toBe(true)
    expect(onWidgets).not.toHaveBeenCalled()

    const selectEl = host.querySelector<HTMLSelectElement>('select')!
    expect(selectEl).toBeTruthy()
    let selectEv!: KeyboardEvent
    await act(async () => {
      selectEl.focus()
      selectEv = pressKey(selectEl, 'Backspace')
    })
    expect(selectEv.defaultPrevented).toBe(true)
    expect(onWidgets).not.toHaveBeenCalled()
  })

  it('Backspace on an inspector Switch, slider, or listbox does not remove the layer and calls preventDefault', async () => {
    const { host, onWidgets } = await renderEditor([textLayer])
    await selectWidget(host, 'Text: Hello stream')

    const switchBtn = host.querySelector<HTMLButtonElement>('[role="switch"]')!
    expect(switchBtn).toBeTruthy()
    let switchEv!: KeyboardEvent
    await act(async () => {
      switchBtn.focus()
      switchEv = pressKey(switchBtn, 'Backspace')
    })
    expect(switchEv.defaultPrevented).toBe(true)
    expect(onWidgets).not.toHaveBeenCalled()

    await act(async () => {
      pressKey(switchBtn, 'Delete')
    })
    expect(onWidgets).not.toHaveBeenCalled()

    for (const role of ['slider', 'listbox']) {
      const ctrl = document.createElement('div')
      ctrl.setAttribute('role', role)
      ctrl.tabIndex = 0
      host.appendChild(ctrl)
      let roleEv!: KeyboardEvent
      await act(async () => {
        ctrl.focus()
        roleEv = pressKey(ctrl, 'Backspace')
      })
      expect(roleEv.defaultPrevented).toBe(true)
      expect(onWidgets).not.toHaveBeenCalled()
    }
  })

  it('Backspace in a contenteditable element, ARIA textbox, or IME composition does not remove the layer', async () => {
    const { host, onWidgets } = await renderEditor([textLayer])
    const btn = await selectWidget(host, 'Text: Hello stream')

    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    host.appendChild(editable)
    let ceEv!: KeyboardEvent
    await act(async () => {
      editable.focus()
      ceEv = pressKey(editable, 'Backspace')
    })
    expect(ceEv.defaultPrevented).toBe(false)
    expect(onWidgets).not.toHaveBeenCalled()

    const ariaBox = document.createElement('div')
    ariaBox.setAttribute('role', 'textbox')
    ariaBox.tabIndex = 0
    host.appendChild(ariaBox)
    let roleEv!: KeyboardEvent
    await act(async () => {
      ariaBox.focus()
      roleEv = pressKey(ariaBox, 'Backspace')
    })
    expect(roleEv.defaultPrevented).toBe(false)
    expect(onWidgets).not.toHaveBeenCalled()

    await act(async () => {
      btn.focus()
      pressKey(btn, 'Backspace', { isComposing: true })
    })
    expect(onWidgets).not.toHaveBeenCalled()

    const imeEv = new KeyboardEvent('keydown', {
      key: 'Backspace',
      bubbles: true,
      cancelable: true,
    })
    Object.defineProperty(imeEv, 'keyCode', { value: 229 })
    await act(async () => {
      btn.dispatchEvent(imeEv)
    })
    expect(onWidgets).not.toHaveBeenCalled()
  })

  it('Backspace with modifier keys (Cmd/Ctrl/Alt) does not remove the layer', async () => {
    const { host, onWidgets } = await renderEditor([textLayer])
    const btn = await selectWidget(host, 'Text: Hello stream')

    await act(async () => {
      pressKey(btn, 'Backspace', { metaKey: true })
      pressKey(btn, 'Backspace', { ctrlKey: true })
      pressKey(btn, 'Backspace', { altKey: true })
    })
    expect(onWidgets).not.toHaveBeenCalled()
  })

  it('Backspace while an open modal dialog, alertdialog, or dropdown Menu exists does not remove the layer', async () => {
    const { host, onWidgets } = await renderEditor([textLayer])
    const btn = await selectWidget(host, 'Text: Hello stream')

    const dlg = document.createElement('div')
    dlg.setAttribute('role', 'dialog')
    host.appendChild(dlg)
    await act(async () => {
      pressKey(btn, 'Backspace')
    })
    expect(onWidgets).not.toHaveBeenCalled()
    dlg.remove()

    const nativeDlg = document.createElement('dialog')
    nativeDlg.setAttribute('open', '')
    host.appendChild(nativeDlg)
    await act(async () => {
      pressKey(btn, 'Backspace')
    })
    expect(onWidgets).not.toHaveBeenCalled()
    nativeDlg.remove()

    const alertDlg = document.createElement('div')
    alertDlg.setAttribute('role', 'alertdialog')
    host.appendChild(alertDlg)
    await act(async () => {
      pressKey(btn, 'Backspace')
    })
    expect(onWidgets).not.toHaveBeenCalled()
    alertDlg.remove()

    // Real dropdown menu ("More to add") opens [role="menu"].
    const moreBtn = host.querySelector<HTMLButtonElement>('button[aria-label="More to add"]')!
    await act(async () => {
      moreBtn.click()
    })
    expect(document.body.querySelector('[role="menu"]')).toBeTruthy()
    await act(async () => {
      pressKey(document.body.querySelector('[role="menu"]')!, 'Backspace')
    })
    expect(onWidgets).not.toHaveBeenCalled()
  })

  it('Backspace with a locked layer selected does not remove it and calls preventDefault', async () => {
    const { host, onWidgets } = await renderEditor([lockedLayer])
    const btn = await selectWidget(host, 'Box layer')

    let ev!: KeyboardEvent
    await act(async () => {
      ev = pressKey(btn, 'Backspace')
    })
    expect(ev.defaultPrevented).toBe(true)
    expect(onWidgets).not.toHaveBeenCalled()
  })

  it('Backspace with a brand-locked built-in mark selected does not remove it', async () => {
    const { host, onWidgets } = await renderEditor([brandLayer], { brandLocked: true })
    const btn = await selectWidget(host, 'Ferrocast mark layer')

    let ev!: KeyboardEvent
    await act(async () => {
      ev = pressKey(btn, 'Backspace')
    })
    expect(ev.defaultPrevented).toBe(true)
    expect(onWidgets).not.toHaveBeenCalled()
  })

  it('Backspace with nothing selected calls preventDefault and leaves widgets unchanged', async () => {
    const { host, onWidgets } = await renderEditor([textLayer])
    let ev!: KeyboardEvent
    await act(async () => {
      ev = pressKey(host, 'Backspace')
    })
    expect(ev.defaultPrevented).toBe(true)
    expect(onWidgets).not.toHaveBeenCalled()
  })

  it('ignores Backspace/Delete in readOnly mode', async () => {
    const { host, onWidgets } = await renderEditor([textLayer], { readOnly: true })
    const btn = await selectWidget(host, 'Text: Hello stream')
    let ev!: KeyboardEvent
    await act(async () => {
      ev = pressKey(btn, 'Backspace')
    })
    expect(ev.defaultPrevented).toBe(false)
    expect(onWidgets).not.toHaveBeenCalled()
  })

  it('Cmd/Ctrl+Z after Backspace deletion restores the removed layer at its original z-order', async () => {
    const initial: Widget[] = [goalWidget, textLayer, lockedLayer]
    function HistoryHarness() {
      const h = useHistory<Widget[]>(initial)
      useUndoKeys(h)
      return (
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: h.value }}
          onWidgets={(next, opts) => {
            h.set(next, opts)
          }}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={[]}
          onUploaded={vi.fn()}
        />
      )
    }
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<HistoryHarness />))

    const textBtn = await selectWidget(host, 'Text: Hello stream')
    await act(async () => {
      pressKey(textBtn, 'Backspace')
    })
    expect(host.querySelector('[role="button"][aria-label^="Text: Hello stream"]')).toBeNull()

    await act(async () => {
      pressKey(window, 'z', { ctrlKey: true })
    })
    const buttons = [...host.querySelectorAll('[role="button"][aria-label*=" at "]')].map((n) =>
      n.getAttribute('aria-label'),
    )
    expect(buttons).toHaveLength(3)
    expect(buttons[1]).toContain('Text: Hello stream')
  })

  it('clicking another same-kind layer in Layers moves focus from textarea so Backspace deletes it, and adding blurs textarea', async () => {
    const textTwo: Widget = {
      id: 'l-text-2',
      kind: 'layer',
      x: 200,
      y: 460,
      w: 600,
      h: 120,
      config: { type: 'text', text: 'Second text' },
    }
    const { host, onWidgets } = await renderEditor([textLayer, textTwo])
    await selectWidget(host, 'Text: Hello stream')

    const textarea = host.querySelector<HTMLTextAreaElement>('textarea')!
    await act(async () => {
      textarea.focus()
    })
    expect(document.activeElement).toBe(textarea)

    // Clicking the second text layer in Layers (even in webviews that don't focus buttons on click)
    // moves focus onto that row button so Backspace deletes Second text instead of editing textarea.
    const layersSection = host.querySelector('section[aria-label="Layers"]')!
    const rowBtn = [...layersSection.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Text: Second text'),
    )!
    await act(async () => {
      rowBtn.click()
    })
    expect(document.activeElement).toBe(rowBtn)

    await act(async () => {
      pressKey(rowBtn, 'Backspace')
    })
    expect(onWidgets).toHaveBeenCalledWith([textLayer])

    // Re-focus textarea and click toolbar Text button: textarea blurs so Backspace won't edit text.
    await act(async () => {
      textarea.focus()
    })
    const toolbar = host.querySelector('[role="toolbar"][aria-label="Canvas"]')!
    const addTextBtn = [...toolbar.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Text',
    )!
    await act(async () => {
      addTextBtn.click()
    })
    expect(document.activeElement).not.toBe(textarea)
  })

  it('Trash removal and keyboard delete restore focus to canvas, announce politely, use latest onWidgets, and clean up listener on unmount', async () => {
    const latestWidgets = vi.fn()
    const firstWidgets = vi.fn()
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const renderWith = (cb: (w: Widget[]) => void, widgets: Widget[]) =>
      act(async () =>
        root!.render(
          <>
            <LayoutEditor
              layout={{ name: 'Main', width: 1920, height: 1080, widgets }}
              onWidgets={cb}
              state={EMPTY_STATE}
              themes={[]}
              goals={[]}
              onGoalCreated={vi.fn()}
              preview={false}
              media={[]}
              onUploaded={vi.fn()}
            />
            <Toaster />
          </>,
        ),
      )

    await renderWith(firstWidgets, [goalWidget, textLayer])
    await renderWith(latestWidgets, [goalWidget, textLayer])

    // Keyboard shortcuts trigger is a focusable InfoTip button.
    expect(host.querySelector('button[aria-label="Keyboard shortcuts"]')).toBeTruthy()

    // Select text layer and remove via Trash button: canvas gets focus + polite live announcement.
    await selectWidget(host, 'Text: Hello stream')
    const trashBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Remove layer"]')!
    await act(async () => {
      trashBtn.click()
    })
    expect(latestWidgets).toHaveBeenCalledWith([goalWidget])
    expect(firstWidgets).not.toHaveBeenCalled()
    const canvasEl = host.querySelector('[role="group"][aria-label="Main layout, 1920 by 1080"]')
    expect(document.activeElement).toBe(canvasEl)
    expect(host.querySelector('[aria-live="polite"]')?.textContent).toContain(
      'Removed Text: Hello stream. Press Cmd or Ctrl + Z to undo.',
    )

    // Keyboard delete after onWidgets swap calls latestWidgets, not stale firstWidgets.
    const goalBtn = await selectWidget(host, 'Goal widget')
    await act(async () => {
      pressKey(goalBtn, 'Delete')
    })
    expect(latestWidgets).toHaveBeenCalledTimes(2)
    expect(firstWidgets).not.toHaveBeenCalled()

    // Unmount cleans up the window keydown listener so Backspace is no longer intercepted.
    await act(async () => root?.unmount())
    root = null
    let afterEv!: KeyboardEvent
    await act(async () => {
      afterEv = pressKey(document.body, 'Backspace')
    })
    expect(afterEv.defaultPrevented).toBe(false)
  })
})

describe('LayoutEditor same-millisecond layer ID uniqueness (Extra bug #5)', () => {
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
    vi.useRealTimers()
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
  })

  it('assigns distinct IDs when adding and duplicating layers within the same millisecond', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-26T12:00:00.000Z'))

    const hUpdates: Widget[][] = []
    function ControlledHarness() {
      const h = useHistory<Widget[]>([])
      return (
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: h.value }}
          onWidgets={(next, opts) => {
            hUpdates.push(next)
            h.set(next, opts)
          }}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={[]}
          onUploaded={vi.fn()}
        />
      )
    }

    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<ControlledHarness />))

    const toolbar = host.querySelector('[role="toolbar"][aria-label="Canvas"]')!
    const textBtn = [...toolbar.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Text',
    )!
    await act(async () => {
      textBtn.click()
    })
    await act(async () => {
      textBtn.click()
    })

    const dupBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Duplicate"]')!
    await act(async () => {
      dupBtn.click()
    })
    await act(async () => {
      dupBtn.click()
    })

    const latest = hUpdates.at(-1) ?? []
    expect(latest).toHaveLength(4)
    expect(new Set(latest.map((w) => w.id)).size).toBe(4)

    // Deleting one added/duplicated layer leaves the other 3 intact.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-label="Remove layer"]')!.click()
    })
    expect(hUpdates.at(-1)).toHaveLength(3)
  })

  it('keeps a single stable ResizeObserver when fitViewport resizes and clears header/banners in inspector', async () => {
    const origMatchMedia = window.matchMedia
    window.matchMedia = ((q: string) => ({
      matches: q.includes('min-width: 1024px') && q.includes('min-height: 640px'),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia

    const observers: Array<{ cb: () => void; targets: Element[]; disconnected: boolean }> = []
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      entry: { cb: () => void; targets: Element[]; disconnected: boolean }
      constructor(cb: () => void) {
        this.entry = { cb, targets: [], disconnected: false }
        observers.push(this.entry)
      }
      observe(el: Element) {
        this.entry.targets.push(el)
      }
      unobserve() {}
      disconnect() {
        this.entry.disconnected = true
      }
    }

    let stageW = 800
    let stageH = 450
    vi.spyOn(HTMLDivElement.prototype, 'clientWidth', 'get').mockImplementation(function (
      this: HTMLDivElement,
    ) {
      if (this.className.includes('fc-overlay-stage-inner')) return stageW
      return 400
    })
    vi.spyOn(HTMLDivElement.prototype, 'clientHeight', 'get').mockImplementation(function (
      this: HTMLDivElement,
    ) {
      if (this.className.includes('fc-overlay-stage-inner')) return stageH
      return 225
    })

    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    try {
      await act(async () =>
        root!.render(
          <LayoutEditor
            layout={{ name: 'Main', width: 1920, height: 1080, widgets: [] }}
            onWidgets={vi.fn()}
            state={EMPTY_STATE}
            themes={[]}
            goals={[]}
            onGoalCreated={vi.fn()}
            preview={false}
            media={[]}
            onUploaded={vi.fn()}
            fitViewport
          />,
        ),
      )

      const initialObserverCount = observers.length
      expect(initialObserverCount).toBe(1)

      for (const [w, h] of [
        [760, 420],
        [720, 400],
        [680, 380],
        [640, 360],
      ]) {
        stageW = w!
        stageH = h!
        await act(async () => {
          for (const o of observers) {
            if (!o.disconnected) o.cb()
          }
          await new Promise((r) => setTimeout(r, 20))
        })
      }

      // Resizing the stage must NOT disconnect and recreate ResizeObservers on every step.
      expect(observers.length).toBe(initialObserverCount)
      expect(observers.every((o) => !o.disconnected)).toBe(true)

      await act(async () =>
        root!.render(
          <LayoutEditor
            layout={{ name: 'Main', width: 1920, height: 1080, widgets: [] }}
            onWidgets={vi.fn()}
            state={EMPTY_STATE}
            themes={[]}
            goals={[]}
            onGoalCreated={vi.fn()}
            preview={false}
            media={[]}
            onUploaded={vi.fn()}
            fitViewport={false}
          />,
        ),
      )

      const inspector = host.querySelector<HTMLElement>('aside[aria-label="Inspector"]')!
      expect(inspector.className).not.toContain('xl:top-4')
      expect(inspector.className).toContain('var(--fc-top,56px)')
      expect(inspector.className).toContain('var(--fc-banners,0px)')
      expect(inspector.className).toContain('var(--fc-statusbar,0px)')
    } finally {
      vi.restoreAllMocks()
      window.matchMedia = origMatchMedia
    }
  })
})

describe('Video layer & Text motion controls', () => {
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
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  function setSelectValue(el: HTMLSelectElement, value: string) {
    const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
    set.call(el, value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }

  it('adds a video layer with two-file picker, InfoTip, and playback/appearance fields', async () => {
    const media = [
      { id: 'vidwebm1', kind: 'video' as const, name: 'intro.webm', bytes: 1000, url: '/m/1' },
      { id: 'vidmp41', kind: 'video' as const, name: 'intro.mp4', bytes: 1200, url: '/m/2' },
      { id: 'post1', kind: 'image' as const, name: 'poster.webp', bytes: 300, url: '/m/3' },
    ]
    const videoLayer: Widget = {
      id: 'l-vid',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 640,
      h: 360,
      config: {
        type: 'video',
        media: 'vidwebm1',
        fit: 'contain',
        radius: 0,
        loop: true,
        muted: true,
        volume: 1,
        playback_rate: 1,
        hue: 0,
      },
    }
    const onWidgets = vi.fn()
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <>
          <LayoutEditor
            layout={{ name: 'Main', width: 1920, height: 1080, widgets: [videoLayer] }}
            onWidgets={onWidgets}
            state={EMPTY_STATE}
            themes={[]}
            goals={[]}
            onGoalCreated={vi.fn()}
            preview={false}
            media={media}
            onUploaded={vi.fn()}
          />
          <Toaster />
        </>,
      ),
    )

    // Verify Video appears in the More menu.
    const moreBtn = host.querySelector<HTMLButtonElement>('button[aria-label="More to add"]')!
    await act(async () => {
      moreBtn.click()
    })
    const videoMenuItem = [...document.body.querySelectorAll('[role="menuitem"]')].find((b) =>
      b.textContent?.includes('Video'),
    ) as HTMLElement | undefined
    expect(videoMenuItem).toBeTruthy()
    await act(async () => {
      videoMenuItem!.click()
    })
    expect(onWidgets).toHaveBeenCalledTimes(1)
    const added = onWidgets.mock.calls.at(-1)?.[0] as Widget[]
    // A new layer is added next to the existing one, which is left as it was.
    expect(added).toHaveLength(2)
    expect(added[0]).toEqual(videoLayer)
    const fresh = added[1]!
    expect(fresh.id).not.toBe(videoLayer.id)
    expect(fresh.kind).toBe('layer')
    expect(fresh.config).toMatchObject({ type: 'video', media: 'vidwebm1' })

    onWidgets.mockClear()
    const vidBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    await act(async () => {
      vidBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const inspector = host.querySelector('aside[aria-label="Inspector"]')!
    expect(inspector.textContent).toContain(
      'Safari and the Mac app need an HEVC MP4 with alpha for see-through video',
    )
    expect(inspector.textContent).toContain('Video')
    expect(inspector.textContent).toContain('Mac copy')
    expect(inspector.textContent).toContain('Poster')
    expect(inspector.textContent).toContain('Corner radius')
    expect(inspector.textContent).toContain('Loop')
    expect(inspector.textContent).toContain('Muted')
    expect(inspector.textContent).toContain('Volume')
    expect(inspector.textContent).toContain('Speed')
    expect(inspector.textContent).toContain('Hue')

    const macLabel = [...inspector.querySelectorAll('label')].find((l) =>
      l.textContent?.startsWith('Mac copy'),
    )!
    const macSelect = document.getElementById(macLabel.getAttribute('for')!) as HTMLSelectElement
    await act(async () => {
      setSelectValue(macSelect, 'vidmp41')
    })
    const updated = onWidgets.mock.calls.at(-1)?.[0] as Widget[]
    expect(updated[0]?.config).toMatchObject({ type: 'video', alt_media: 'vidmp41' })
  })

  it('offers Text motion select on text layers', async () => {
    const textLayer: Widget = {
      id: 'l-txt',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 600,
      h: 120,
      config: { type: 'text', text: 'Starting soon' },
    }
    const onWidgets = vi.fn()
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [textLayer] }}
          onWidgets={onWidgets}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={[]}
          onUploaded={vi.fn()}
        />,
      ),
    )

    const txtBox = host.querySelector<HTMLElement>(
      '[role="button"][aria-label^="Text: Starting soon"]',
    )!
    await act(async () => {
      txtBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const inspector = host.querySelector('aside[aria-label="Inspector"]')!
    const motionLabel = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent === 'Text motion',
    )!
    expect(motionLabel).toBeTruthy()
    const select = document.getElementById(motionLabel.getAttribute('for')!) as HTMLSelectElement
    const options = [...select.options].map((o) => o.value)
    expect(options).toEqual(
      expect.arrayContaining(['none', 'wave', 'bounce', 'decode', 'cascade', 'spin']),
    )

    await act(async () => {
      setSelectValue(select, 'decode')
    })
    const nextWidgets = onWidgets.mock.calls.at(-1)?.[0] as Widget[]
    expect(nextWidgets[0]?.config).toMatchObject({ type: 'text', text_anim: 'decode' })
  })

  it('offers the letter loops (and no retired sweep) on a text layer and a live label, and writes them to the config', async () => {
    const textLayer: Widget = {
      id: 'l-txt',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 600,
      h: 120,
      config: { type: 'text', text: 'Starting soon', text_anim: 'shine' },
    }
    const label: Widget = {
      id: 'w-lbl',
      kind: 'label',
      x: 200,
      y: 400,
      w: 420,
      h: 64,
      config: { source: 'latest_follower', template: 'Latest: {value}', theme: 'molten' },
    }
    const onWidgets = vi.fn()
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [textLayer, label] }}
          onWidgets={onWidgets}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={[]}
          onUploaded={vi.fn()}
        />,
      ),
    )
    const selectFor = (name: string) => {
      const inspector = host.querySelector('aside[aria-label="Inspector"]')!
      const l = [...inspector.querySelectorAll('label')].find((x) => x.textContent === name)!
      return document.getElementById(l.getAttribute('for')!) as HTMLSelectElement
    }
    const pick = async (selector: string) => {
      await act(async () => {
        host
          .querySelector<HTMLElement>(selector)!
          .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      })
    }

    await pick('[role="button"][aria-label^="Text: Starting soon"]')
    const motion = selectFor('Text motion')
    const motionOptions = [...motion.options].map((o) => o.value)
    // The old Shine stays visible only because this layer still uses it.
    expect(motionOptions).toContain('shine')
    expect(motionOptions).toEqual(expect.arrayContaining(['fade_up', 'zoom_in', 'word_rise']))
    const loop = selectFor('Letters while showing')
    expect([...loop.options].map((o) => o.value)).toEqual(
      expect.arrayContaining(['none', 'wave', 'jello', 'halo']),
    )
    expect(loop.value).toBe('none')
    await act(async () => {
      setSelectValue(loop, 'jello')
    })
    expect((onWidgets.mock.calls.at(-1)?.[0] as Widget[])[0]?.config).toMatchObject({
      type: 'text',
      text_loop: 'jello',
    })

    await pick('[role="button"][aria-label^="Label widget"]')
    const lblMotion = selectFor('Text motion')
    // A label that does not use Shine is not offered it.
    expect([...lblMotion.options].map((o) => o.value)).not.toContain('shine')
    await act(async () => {
      setSelectValue(selectFor('Letters while showing'), 'tada')
    })
    expect((onWidgets.mock.calls.at(-1)?.[0] as Widget[])[1]?.config).toMatchObject({
      source: 'latest_follower',
      text_loop: 'tada',
    })
    await act(async () => {
      setSelectValue(selectFor('Text motion'), 'word_rise')
    })
    expect((onWidgets.mock.calls.at(-1)?.[0] as Widget[])[1]?.config).toMatchObject({
      text_anim: 'word_rise',
    })
  })

  it('does not offer the retired gold and holo frame rings, but keeps the current one', async () => {
    const frame = (id: string, variant?: 'gold' | 'holo' | 'hud'): Widget => ({
      id,
      kind: 'layer',
      x: 100,
      y: 100,
      w: 400,
      h: 200,
      config: { type: 'frame', style: 'line', ...(variant ? { variant } : {}) },
    })
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const lookOptions = async (w: Widget) => {
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      await act(async () =>
        root!.render(
          <LayoutEditor
            layout={{ name: 'Main', width: 1920, height: 1080, widgets: [w] }}
            onWidgets={vi.fn()}
            state={EMPTY_STATE}
            themes={[]}
            goals={[]}
            onGoalCreated={vi.fn()}
            preview={false}
            media={[]}
            onUploaded={vi.fn()}
          />,
        ),
      )
      await act(async () => {
        host
          .querySelector<HTMLElement>('[role="button"][aria-label*=" at 100, 100, 400 by 200"]')!
          .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      })
      const inspector = host.querySelector('aside[aria-label="Inspector"]')!
      const l = [...inspector.querySelectorAll('label')].find((x) => x.textContent === 'Look')!
      const sel = document.getElementById(l.getAttribute('for')!) as HTMLSelectElement
      const out = [...sel.options].map((o) => o.value)
      await act(async () => root?.unmount())
      root = null
      host.remove()
      return out
    }
    const fresh = await lookOptions(frame('f1', 'hud'))
    expect(fresh).toEqual(expect.arrayContaining(['', 'hud', 'tube', 'deco']))
    expect(fresh).not.toContain('gold')
    expect(fresh).not.toContain('holo')
    const savedGold = await lookOptions(frame('f2', 'gold'))
    expect(savedGold).toContain('gold')
    expect(savedGold).not.toContain('holo')
    const savedHolo = await lookOptions(frame('f3', 'holo'))
    expect(savedHolo).toContain('holo')
    expect(savedHolo).not.toContain('gold')
  })

  it('does not offer the retired Shimmer pattern, but keeps it for a shape that already has it', async () => {
    const shape = (id: string, pattern?: 'shimmer'): Widget => ({
      id,
      kind: 'layer',
      x: 100,
      y: 100,
      w: 400,
      h: 200,
      config: { type: 'shape', shape: 'rect', fill: '#16191e', ...(pattern ? { pattern } : {}) },
    })
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const patternOptions = async (w: Widget) => {
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      await act(async () =>
        root!.render(
          <LayoutEditor
            layout={{ name: 'Main', width: 1920, height: 1080, widgets: [w] }}
            onWidgets={vi.fn()}
            state={EMPTY_STATE}
            themes={[]}
            goals={[]}
            onGoalCreated={vi.fn()}
            preview={false}
            media={[]}
            onUploaded={vi.fn()}
          />,
        ),
      )
      await act(async () => {
        host
          .querySelector<HTMLElement>('[role="button"][aria-label*=" at 100, 100, 400 by 200"]')!
          .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      })
      const inspector = host.querySelector('aside[aria-label="Inspector"]')!
      const l = [...inspector.querySelectorAll('label')].find((x) => x.textContent === 'Pattern')!
      const sel = document.getElementById(l.getAttribute('for')!) as HTMLSelectElement
      const out = [...sel.options].map((o) => o.value)
      await act(async () => root?.unmount())
      root = null
      host.remove()
      return out
    }
    const fresh = await patternOptions(shape('s1'))
    expect(fresh).toEqual(expect.arrayContaining(['', 'confetti', 'grid', 'eq']))
    expect(fresh).not.toContain('shimmer')
    const saved = await patternOptions(shape('s2', 'shimmer'))
    expect(saved).toContain('shimmer')
  })

  it('Text motion is off for the flip and roll timers (they have their own motion) and on for the others', async () => {
    const motionSelect = async (look: CountdownLook | undefined) => {
      const layer: Widget = {
        id: 'l-cd',
        kind: 'layer',
        x: 100,
        y: 100,
        w: 600,
        h: 120,
        config: {
          type: 'text',
          text: '{time}',
          countdown: 600,
          ...(look ? { countdown_look: look } : {}),
        },
      }
      useLive.setState({
        conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
      })
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      await act(async () =>
        root!.render(
          <LayoutEditor
            layout={{ name: 'Main', width: 1920, height: 1080, widgets: [layer] }}
            onWidgets={vi.fn()}
            state={EMPTY_STATE}
            themes={[]}
            goals={[]}
            onGoalCreated={vi.fn()}
            preview={false}
            media={[]}
            onUploaded={vi.fn()}
          />,
        ),
      )
      const box = host.querySelector<HTMLElement>('[role="button"][aria-label^="Text:"]')!
      await act(async () => {
        box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
      })
      const inspector = host.querySelector('aside[aria-label="Inspector"]')!
      const label = [...inspector.querySelectorAll('label')].find(
        (l) => l.textContent === 'Text motion',
      )!
      const select = document.getElementById(label.getAttribute('for')!) as HTMLSelectElement
      const out = { disabled: select.disabled, note: inspector.textContent ?? '' }
      await act(async () => root!.unmount())
      root = null
      host.remove()
      return out
    }
    for (const look of ['flip', 'roll'] as const) {
      const r = await motionSelect(look)
      expect(r.disabled).toBe(true)
      expect(r.note).toContain('each have their own motion')
    }
    for (const look of [undefined, 'ring', 'bar', 'words'] as const) {
      expect((await motionSelect(look)).disabled).toBe(false)
    }
  })

  it('applies a slow MediaPicker upload onto the latest layout without undoing Loop toggles or dropping newly added layers', async () => {
    let resolveUpload!: (m: Media) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), upload, mediaUrl } } as never,
    })

    const videoLayer: Widget = {
      id: 'l-vid',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 640,
      h: 360,
      config: {
        type: 'video',
        media: 'vidwebm1',
        fit: 'contain',
        radius: 0,
        loop: true,
        muted: true,
        volume: 1,
        playback_rate: 1,
        hue: 0,
      },
    }

    let latestWidgets: Widget[] = [videoLayer]
    function ControlledHarness() {
      const h = useHistory<Widget[]>([videoLayer])
      const [media, setMedia] = useState<Media[]>([])
      latestWidgets = h.value
      return (
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: h.value }}
          onWidgets={(next, opts) => {
            latestWidgets = next
            h.set(next, opts)
          }}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={media}
          onUploaded={(m) => setMedia((prev) => [...prev, m])}
        />
      )
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <ControlledHarness />
          <Toaster />
        </>,
      )
    })

    const vidBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    await act(async () => {
      vidBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const inspector = host.querySelector('aside[aria-label="Inspector"]')!
    const videoLabel = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent?.trim() === 'Video',
    )!
    const videoSelect = document.getElementById(
      videoLabel.getAttribute('for')!,
    ) as HTMLSelectElement
    const fileInput = videoSelect.parentElement!.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    const file = new File(['video'], 'slow.webm', { type: 'video/webm' })
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(1)

    // While upload is pending: toggle Loop off and add a new Text layer (which also changes selection).
    const loopLabel = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent?.trim() === 'Loop',
    )!
    const loopSwitch = document.getElementById(loopLabel.getAttribute('for')!) as HTMLButtonElement
    await act(async () => {
      loopSwitch.click()
    })

    const toolbar = host.querySelector('[role="toolbar"][aria-label="Canvas"]')!
    const textBtn = [...toolbar.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Text',
    )!
    await act(async () => {
      textBtn.click()
    })
    expect(latestWidgets).toHaveLength(2)
    expect(latestWidgets.find((w) => w.id === 'l-vid')?.config).toMatchObject({
      type: 'video',
      loop: false,
    })

    await act(async () => {
      resolveUpload({
        id: 'vid-slow-1',
        kind: 'video',
        name: 'slow.webm',
        bytes: 5,
        url: '/m/slow',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(latestWidgets).toHaveLength(2)
    expect(latestWidgets.find((w) => w.id === 'l-vid')?.config).toMatchObject({
      type: 'video',
      media: 'vid-slow-1',
      loop: false,
    })
    expect(latestWidgets.some((w) => w.kind === 'layer' && w.config.type === 'text')).toBe(true)
  })

  it('does nothing when a slow MediaPicker upload resolves after the video layer was removed', async () => {
    let resolveUpload!: (m: Media) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), upload, mediaUrl } } as never,
    })

    const videoLayer: Widget = {
      id: 'l-vid',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 640,
      h: 360,
      config: {
        type: 'video',
        media: 'vidwebm1',
      },
    }

    const onWidgetsSpy = vi.fn()
    let latestWidgets: Widget[] = [videoLayer]
    function ControlledHarness() {
      const h = useHistory<Widget[]>([videoLayer])
      const [media, setMedia] = useState<Media[]>([])
      latestWidgets = h.value
      return (
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: h.value }}
          onWidgets={(next, opts) => {
            onWidgetsSpy(next, opts)
            latestWidgets = next
            h.set(next, opts)
          }}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={media}
          onUploaded={(m) => setMedia((prev) => [...prev, m])}
        />
      )
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <ControlledHarness />
          <Toaster />
        </>,
      )
    })

    const vidBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    await act(async () => {
      vidBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const inspector = host.querySelector('aside[aria-label="Inspector"]')!
    const videoLabel = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent?.trim() === 'Video',
    )!
    const videoSelect = document.getElementById(
      videoLabel.getAttribute('for')!,
    ) as HTMLSelectElement
    const fileInput = videoSelect.parentElement!.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    const file = new File(['video'], 'gone.webm', { type: 'video/webm' })
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(1)

    const removeBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Remove layer"]')!
    await act(async () => {
      removeBtn.click()
    })
    expect(latestWidgets).toHaveLength(0)
    const callsAfterRemove = onWidgetsSpy.mock.calls.length

    await act(async () => {
      resolveUpload({
        id: 'vid-gone-1',
        kind: 'video',
        name: 'gone.webm',
        bytes: 5,
        url: '/m/gone',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(latestWidgets).toHaveLength(0)
    expect(onWidgetsSpy).toHaveBeenCalledTimes(callsAfterRemove)
  })

  it('preserves a mid-drag upload patch when pointermove and pointerup finish moving the widget', async () => {
    let resolveUpload!: (m: Media) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), upload, mediaUrl } } as never,
    })

    const videoLayer: Widget = {
      id: 'l-vid',
      kind: 'layer',
      x: 96,
      y: 96,
      w: 640,
      h: 360,
      config: {
        type: 'video',
        media: 'vidwebm1',
        fit: 'contain',
        radius: 0,
        loop: true,
        muted: true,
        volume: 1,
        playback_rate: 1,
        hue: 0,
      },
    }

    let latestHistory!: ReturnType<typeof useHistory<Widget[]>>
    function ControlledHarness() {
      const h = useHistory<Widget[]>([videoLayer])
      const [media, setMedia] = useState<Media[]>([])
      latestHistory = h
      return (
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: h.value }}
          onWidgets={(next, opts) => h.set(next, opts)}
          onUpdateWidgets={(fn, opts) => h.set((prev) => fn(prev), opts)}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={media}
          onUploaded={(m) => setMedia((prev) => [...prev, m])}
        />
      )
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <ControlledHarness />
          <Toaster />
        </>,
      )
    })

    const vidBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    const canvas = host.querySelector<HTMLElement>(
      '[role="group"][aria-label="Main layout, 1920 by 1080"]',
    )!
    await act(async () => {
      vidBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const inspector = host.querySelector('aside[aria-label="Inspector"]')!
    const videoLabel = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent?.trim() === 'Video',
    )!
    const videoSelect = document.getElementById(
      videoLabel.getAttribute('for')!,
    ) as HTMLSelectElement
    const fileInput = videoSelect.parentElement!.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    const file = new File(['video'], 'mid-drag.webm', { type: 'video/webm' })
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(1)

    // Begin dragging the video layer on the canvas (scale = 0.5 -> +20px X, +12px Y = +40, +24).
    await act(async () => {
      vidBox.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 200, clientY: 200 }),
      )
      canvas.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientX: 220, clientY: 212 }),
      )
    })
    expect(latestHistory.value[0]).toMatchObject({ x: 136, y: 120 })

    // Upload completes mid-drag before pointermove/pointerup finishes.
    await act(async () => {
      resolveUpload({
        id: 'vid-mid-drag',
        kind: 'video',
        name: 'mid-drag.webm',
        bytes: 5,
        url: '/m/mid',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    // The upload must not move the layer: its position and the new file land together.
    expect(latestHistory.value[0]).toMatchObject({
      x: 136,
      y: 120,
      config: { type: 'video', media: 'vid-mid-drag' },
    })

    await act(async () => {
      canvas.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientX: 240, clientY: 224 }),
      )
      canvas.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, clientX: 240, clientY: 224 }),
      )
    })

    expect(latestHistory.value[0]).toMatchObject({
      x: 176,
      y: 144,
      config: { type: 'video', media: 'vid-mid-drag' },
    })
  })

  it('commits one history entry across multiple pointermoves during a drag', async () => {
    const videoLayer: Widget = {
      id: 'l-vid',
      kind: 'layer',
      x: 96,
      y: 96,
      w: 640,
      h: 360,
      config: { type: 'video', media: 'vidwebm1' },
    }

    let latestHistory!: ReturnType<typeof useHistory<Widget[]>>
    function ControlledHarness() {
      const h = useHistory<Widget[]>([videoLayer])
      latestHistory = h
      return (
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: h.value }}
          onWidgets={(next, opts) => h.set(next, opts)}
          onUpdateWidgets={(fn, opts) => h.set((prev) => fn(prev), opts)}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={[]}
          onUploaded={vi.fn()}
        />
      )
    }

    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<ControlledHarness />)
    })

    const vidBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    const canvas = host.querySelector<HTMLElement>(
      '[role="group"][aria-label="Main layout, 1920 by 1080"]',
    )!

    await act(async () => {
      vidBox.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 200, clientY: 200 }),
      )
    })
    await act(async () => {
      canvas.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientX: 220, clientY: 212 }),
      )
      canvas.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientX: 240, clientY: 224 }),
      )
      canvas.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, clientX: 260, clientY: 232 }),
      )
      canvas.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, clientX: 260, clientY: 232 }),
      )
    })

    expect(latestHistory.value[0]).toMatchObject({ x: 216, y: 160 })
    expect(latestHistory.canUndo).toBe(true)

    await act(async () => {
      latestHistory.undo()
    })
    expect(latestHistory.value[0]).toMatchObject({ x: 96, y: 96 })
    expect(latestHistory.canUndo).toBe(false)
  })

  it('limits Mac copy library options and upload to MP4 while keeping primary Video open to WebM and MP4', async () => {
    const upload = vi.fn(async (f: Blob) => {
      const name = f instanceof File ? f.name : 'upload'
      return {
        id: `up-${name}`,
        kind: 'video',
        name,
        bytes: 10,
        url: `/m/${name}`,
      } satisfies Media
    })
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), upload, mediaUrl } } as never,
    })

    const initialMedia: Media[] = [
      { id: 'vidwebm1', kind: 'video', name: 'intro.webm', bytes: 1000, url: '/m/1' },
      { id: 'vidmp41', kind: 'video', name: 'intro.mp4', bytes: 1200, url: '/m/2' },
      { id: 'post1', kind: 'image', name: 'poster.webp', bytes: 300, url: '/m/3' },
    ]
    const videoLayer: Widget = {
      id: 'l-vid',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 640,
      h: 360,
      config: {
        type: 'video',
        media: 'vidwebm1',
      },
    }

    let latestHistory!: ReturnType<typeof useHistory<Widget[]>>
    function ControlledHarness() {
      const h = useHistory<Widget[]>([videoLayer])
      const [media, setMedia] = useState<Media[]>(initialMedia)
      latestHistory = h
      return (
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: h.value }}
          onWidgets={(next, opts) => h.set(next, opts)}
          onUpdateWidgets={(fn, opts) => h.set((prev) => fn(prev), opts)}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={media}
          onUploaded={(m) => setMedia((prev) => [...prev, m])}
        />
      )
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <ControlledHarness />
          <Toaster />
        </>,
      )
    })

    const vidBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    await act(async () => {
      vidBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const inspector = host.querySelector('aside[aria-label="Inspector"]')!
    const videoLabel = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent?.trim() === 'Video',
    )!
    const videoSelect = document.getElementById(
      videoLabel.getAttribute('for')!,
    ) as HTMLSelectElement
    const macLabel = [...inspector.querySelectorAll('label')].find((l) =>
      l.textContent?.startsWith('Mac copy'),
    )!
    const macSelect = document.getElementById(macLabel.getAttribute('for')!) as HTMLSelectElement

    expect([...videoSelect.options].map((o) => o.value)).toEqual(['', 'vidwebm1', 'vidmp41'])
    expect([...macSelect.options].map((o) => o.value)).toEqual(['', 'vidmp41'])

    const macInput = macSelect.parentElement!.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    for (const bad of [
      new File(['webm'], 'bad.webm', { type: 'video/webm' }),
      new File(['webm'], 'bad-no-mime.webm', { type: '' }),
    ]) {
      Object.defineProperty(macInput, 'files', { value: [bad], configurable: true })
      await act(async () => {
        macInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    expect(upload).not.toHaveBeenCalled()
    expect(latestHistory.value[0]?.config).toMatchObject({ type: 'video', media: 'vidwebm1' })
    expect(
      (latestHistory.value[0]?.config as { alt_media?: string } | undefined)?.alt_media,
    ).toBeUndefined()

    const mp4File = new File(['mp4'], 'mac-copy.mp4', { type: 'video/mp4' })
    Object.defineProperty(macInput, 'files', { value: [mp4File], configurable: true })
    await act(async () => {
      macInput.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(upload).toHaveBeenCalledTimes(1)
    expect(latestHistory.value[0]?.config).toMatchObject({
      type: 'video',
      media: 'vidwebm1',
      alt_media: 'up-mac-copy.mp4',
    })

    const videoInput = videoSelect.parentElement!.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    const webmFile = new File(['webm'], 'main.webm', { type: 'video/webm' })
    Object.defineProperty(videoInput, 'files', { value: [webmFile], configurable: true })
    await act(async () => {
      videoInput.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(upload).toHaveBeenCalledTimes(2)
    expect(latestHistory.value[0]?.config).toMatchObject({
      type: 'video',
      media: 'up-main.webm',
      alt_media: 'up-mac-copy.mp4',
    })
  })

  it('composes a Picture upload addition with a pending video upload patch in the same batch and checks the 40-layer limit on latest state', async () => {
    let resolveVideo!: (m: Media) => void
    let resolvePicture!: (m: Media) => void
    let resolveLimitPicture!: (m: Media) => void
    const upload = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Media>((resolve) => {
            resolveVideo = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Media>((resolve) => {
            resolvePicture = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Media>((resolve) => {
            resolveLimitPicture = resolve
          }),
      )
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), upload, mediaUrl } } as never,
    })

    const videoLayer: Widget = {
      id: 'l-vid',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 640,
      h: 360,
      config: { type: 'video', media: 'vidwebm1' },
    }

    let latestHistory!: ReturnType<typeof useHistory<Widget[]>>
    function ControlledHarness({ initial }: { initial: Widget[] }) {
      const h = useHistory<Widget[]>(initial)
      const [media, setMedia] = useState<Media[]>([])
      latestHistory = h
      return (
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: h.value }}
          onWidgets={(next, opts) => h.set(next, opts)}
          onUpdateWidgets={(fn, opts) => h.set((prev) => fn(prev), opts)}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={false}
          media={media}
          onUploaded={(m) => setMedia((prev) => [...prev, m])}
        />
      )
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <ControlledHarness initial={[videoLayer]} />
          <Toaster />
        </>,
      )
    })

    const vidBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    await act(async () => {
      vidBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })

    const inspector = host.querySelector('aside[aria-label="Inspector"]')!
    const videoLabel = [...inspector.querySelectorAll('label')].find(
      (l) => l.textContent?.trim() === 'Video',
    )!
    const videoSelect = document.getElementById(
      videoLabel.getAttribute('for')!,
    ) as HTMLSelectElement
    const videoInput = videoSelect.parentElement!.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    const toolbar = host.querySelector('[role="toolbar"][aria-label="Canvas"]')!
    const pictureInput = toolbar.querySelector('input[type="file"]') as HTMLInputElement

    const vidFile = new File(['vid'], 'next.webm', { type: 'video/webm' })
    const picFile = new File(['png'], 'badge.png', { type: 'image/png' })
    Object.defineProperty(videoInput, 'files', { value: [vidFile], configurable: true })
    Object.defineProperty(pictureInput, 'files', { value: [picFile], configurable: true })

    await act(async () => {
      videoInput.dispatchEvent(new Event('change', { bubbles: true }))
      pictureInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(2)

    // Both completions run in one batched turn before the parent re-renders.
    await act(async () => {
      resolveVideo({
        id: 'vid-new-1',
        kind: 'video',
        name: 'next.webm',
        bytes: 3,
        url: '/m/vid-new-1',
      })
      resolvePicture({
        id: 'img-new-1',
        kind: 'image',
        name: 'badge.png',
        bytes: 3,
        url: '/m/img-new-1',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(latestHistory.value).toHaveLength(2)
    expect(latestHistory.value.find((w) => w.id === 'l-vid')?.config).toMatchObject({
      type: 'video',
      media: 'vid-new-1',
    })
    const addedPic = latestHistory.value.find(
      (w) => w.kind === 'layer' && w.config.type === 'image',
    )
    expect(addedPic?.config).toMatchObject({ type: 'image', media: 'img-new-1' })
    expect(new Set(latestHistory.value.map((w) => w.id)).size).toBe(2)
    expect(host.querySelector('aside[aria-label="Inspector"] h2')?.textContent).toBe('Picture')

    // With 39 layers, adding a Text layer and resolving Picture in one batch enforces the 40-layer cap.
    const thirtyNine: Widget[] = Array.from({ length: 39 }, (_, i) => ({
      id: `l-fill-${i}`,
      kind: 'layer',
      x: 40,
      y: 40,
      w: 200,
      h: 80,
      config: { type: 'text', text: `Layer ${i}` },
    }))
    await act(async () => root!.unmount())
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <ControlledHarness initial={thirtyNine} />
          <Toaster />
        </>,
      )
    })

    const limitToolbar = host.querySelector('[role="toolbar"][aria-label="Canvas"]')!
    const limitPicInput = limitToolbar.querySelector('input[type="file"]') as HTMLInputElement
    const textBtn = [...limitToolbar.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Text',
    )!
    Object.defineProperty(limitPicInput, 'files', {
      value: [new File(['png'], 'over-cap.png', { type: 'image/png' })],
      configurable: true,
    })

    await act(async () => {
      limitPicInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(3)

    await act(async () => {
      textBtn.click()
      resolveLimitPicture({
        id: 'img-over-cap',
        kind: 'image',
        name: 'over-cap.png',
        bytes: 3,
        url: '/m/over-cap',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(latestHistory.value).toHaveLength(40)
    expect(latestHistory.value.some((w) => w.kind === 'layer' && w.config.type === 'image')).toBe(
      false,
    )
    expect(currentToasts().some((t) => t.message === 'A layout can hold up to 40 layers.')).toBe(
      true,
    )
  })
})

describe('LayoutEditor live view loads the streamer’s uploaded files', () => {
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
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    vi.restoreAllMocks()
  })

  const layer = (id: string, config: Record<string, unknown>): Widget =>
    ({ id, kind: 'layer', x: 0, y: 0, w: 640, h: 360, config }) as unknown as Widget

  // The engine's media route needs the session, so `media/<id>` (relative to /app/) is the
  // dashboard's own HTML page: the live view must be given the same URL the pickers use.
  it('loads a picture and a video (with its poster) from the engine media URL, not media/<id>', async () => {
    const client = {
      request: vi.fn(async () => undefined),
      mediaUrl: (id: string) => `http://127.0.0.1:47960/api/v1/media/${id}?session=s`,
    }
    useLive.setState({ conn: { client } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <LayoutEditor
          layout={{
            name: 'Main',
            width: 1920,
            height: 1080,
            widgets: [
              layer('pic', { type: 'image', media: 'mpic' }),
              layer('vid', { type: 'video', media: 'mwebm', poster: 'mposter' }),
            ],
          }}
          onWidgets={vi.fn()}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={true}
          media={[]}
          onUploaded={vi.fn()}
        />,
      ),
    )
    const shadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadow).toBeTruthy()
    expect(shadow!.querySelector('img')?.getAttribute('src')).toBe(client.mediaUrl('mpic'))
    const video = shadow!.querySelector('video')!
    expect(video.querySelector('source')?.getAttribute('src')).toBe(client.mediaUrl('mwebm'))
    expect(video.getAttribute('poster')).toBe(client.mediaUrl('mposter'))
  })

  it('uses a demo file’s inline URL as it is', async () => {
    const client = {
      request: vi.fn(async () => undefined),
      mediaUrl: (id: string) => `http://127.0.0.1:1/api/v1/media/${id}?session=s`,
    }
    useLive.setState({ conn: { client } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const media: Media[] = [
      { id: 'mpic', kind: 'image', name: 'Doodle.png', bytes: 1, url: 'blob:demo/1' } as Media,
    ]
    await act(async () =>
      root!.render(
        <LayoutEditor
          layout={{
            name: 'Main',
            width: 1920,
            height: 1080,
            widgets: [layer('pic', { type: 'image', media: 'mpic' })],
          }}
          onWidgets={vi.fn()}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={true}
          media={media}
          onUploaded={vi.fn()}
        />,
      ),
    )
    const shadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadow!.querySelector('img')?.getAttribute('src')).toBe('blob:demo/1')
  })
})

describe('LayoutEditor video layer: a Mac copy that cannot be see-through', () => {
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
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  function Harness() {
    const [widgets, setWidgets] = useState<Widget[]>([
      {
        id: 'vid',
        kind: 'layer',
        x: 0,
        y: 0,
        w: 640,
        h: 360,
        config: { type: 'video', media: 'mwebm' },
      } as unknown as Widget,
    ])
    const [media, setMedia] = useState<Media[]>([
      { id: 'mwebm', kind: 'video', name: 'clip.webm', bytes: 1, url: '' } as Media,
    ])
    return (
      <LayoutEditor
        layout={{ name: 'Main', width: 1920, height: 1080, widgets }}
        onWidgets={setWidgets}
        onUpdateWidgets={(fn) => setWidgets(fn)}
        state={EMPTY_STATE}
        themes={[]}
        goals={[]}
        onGoalCreated={vi.fn()}
        preview={false}
        media={media}
        onUploaded={(m) => setMedia((l) => [...l, m])}
      />
    )
  }

  async function uploadMacCopy(contents: Uint8Array): Promise<HTMLElement> {
    const upload = vi.fn(async (f: File) => ({
      id: 'mmac',
      kind: 'video' as const,
      name: f.name,
      bytes: f.size,
      url: '',
    }))
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), upload, mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Harness />))
    const box = host.querySelector<HTMLElement>('[role="button"][aria-label^="Video layer"]')!
    await act(async () => {
      box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    const mac = [...host.querySelectorAll<HTMLInputElement>('input[type="file"]')].find(
      (i) => i.accept.includes('video/mp4') && !i.accept.includes('webm'),
    )!
    const file = new File([contents as BlobPart], 'mac.mp4', { type: 'video/mp4' })
    Object.defineProperty(mac, 'files', { value: [file], configurable: true })
    await act(async () => {
      mac.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
    return host
  }

  it('says a plain H.264 Mac copy will have a solid back, with an (i)', async () => {
    const host = await uploadMacCopy(mp4Bytes('avc1'))
    const note = host.querySelector('[data-mac-copy-note]')
    expect(note?.textContent).toContain('H.264')
    expect(note?.textContent).toContain('solid back')
    expect(note?.querySelector('button[aria-label]')).not.toBeNull()
  })

  it('says nothing about an HEVC Mac copy', async () => {
    const host = await uploadMacCopy(mp4Bytes('hvc1'))
    expect(host.querySelector('[data-mac-copy-note]')).toBeNull()
    expect(host.textContent).toContain('mac.mp4')
  })
})

describe('Canvas polish: unselected borders, hidden empty alerts, top-edge Goal tag (Commit 3)', () => {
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
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  it('hides dotted outlines on unselected layers, hides empty Alerts until hovered/selected, and places top-edge Goal tag below the box', async () => {
    const alertsWidget: Widget = {
      id: 'w-alerts',
      kind: 'alerts',
      x: 660,
      y: 120,
      w: 600,
      h: 220,
      config: { theme: 'molten', rule_ids: null },
    }
    const goalWidget: Widget = {
      id: 'w-goal',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 480,
      h: 110,
      config: { goal_id: 'g1', theme: 'molten' },
    }
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <LayoutEditor
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [alertsWidget, goalWidget] }}
          onWidgets={vi.fn()}
          state={EMPTY_STATE}
          themes={[]}
          goals={[]}
          onGoalCreated={vi.fn()}
          preview={true}
          media={[]}
          onUploaded={vi.fn()}
        />,
      ),
    )

    const alertsBox = host.querySelector<HTMLElement>(
      '[role="button"][aria-label^="Alerts widget"]',
    )!
    const goalBox = host.querySelector<HTMLElement>('[role="button"][aria-label^="Goal widget"]')!
    expect(alertsBox.className).not.toContain('border-dashed')
    expect(goalBox.className).not.toContain('border-dashed')

    const alertsHint = alertsBox.querySelector<HTMLElement>('[data-alerts-empty-hint="w-alerts"]')!
    expect(alertsHint).toBeTruthy()
    expect(alertsHint.textContent).toContain('Alerts appear here')
    expect(alertsHint.className).toContain('opacity-0')
    expect(alertsHint.className).toContain('group-hover:opacity-100')

    // Select Alerts: hint reveals cleanly
    await act(async () => {
      alertsBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    expect(alertsHint.className).toContain('opacity-100')
    expect(alertsHint.className).not.toContain('opacity-0')

    // Select top-edge Goal (y=40 -> y*scale < 26): tag sits BELOW the widget box so it never covers title
    await act(async () => {
      goalBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    })
    const tag = host.querySelector<HTMLElement>('[data-widget-tag="w-goal"]')!
    expect(tag).toBeTruthy()
    expect(tag.className).toContain('top-[calc(100%+4px)]')
    expect(tag.className).not.toContain('top-1 ')
  })

  it('keeps right-5 badge on wide top-edge widgets and left-aligns narrow top-left widgets inside canvas bounds', async () => {
    const wideGoal: Widget = {
      id: 'w-goal',
      kind: 'goal',
      x: 40,
      y: 40,
      w: 480,
      h: 110,
      config: { goal_id: 'g1', theme: 'molten' },
    }
    const tinyTopLeft: Widget = {
      id: 'w-tiny',
      kind: 'label',
      x: 0,
      y: 0,
      w: 8,
      h: 8,
      config: {
        source: 'latest_follower',
        template: 'Latest: {value}',
        theme: 'molten',
      },
    }
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <Canvas
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [wideGoal, tinyTopLeft] }}
          selected="w-goal"
          onSelect={vi.fn()}
          onChange={vi.fn()}
          preview={false}
          state={EMPTY_STATE}
          readOnly={false}
          brandLocked={false}
          explicitSize={{ width: 960, height: 540, scale: 0.5 }}
          showDimensionBadge
        />,
      ),
    )

    const goalDim = host.querySelector<HTMLElement>('[data-dimension-badge="w-goal"]')!
    expect(goalDim).toBeTruthy()
    expect(goalDim.className).toContain('right-5')

    await act(async () =>
      root!.render(
        <Canvas
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [wideGoal, tinyTopLeft] }}
          selected="w-tiny"
          onSelect={vi.fn()}
          onChange={vi.fn()}
          preview={false}
          state={EMPTY_STATE}
          readOnly={false}
          brandLocked={false}
          explicitSize={{ width: 960, height: 540, scale: 0.5 }}
          showDimensionBadge
        />,
      ),
    )

    const badge = host.querySelector<HTMLElement>('[data-dimension-badge="w-tiny"]')!
    expect(badge).toBeTruthy()
    expect(badge.className).toContain('left-0')
    expect(badge.className).toContain('top-[calc(100%+30px)]')
    expect(badge.className).not.toContain('right-5')
  })

  it('prevents tag/dimension overlap on medium-width long-label top widgets and full-height narrow top widgets', async () => {
    const longTextTop: Widget = {
      id: 'w-long-top',
      kind: 'layer',
      x: 20,
      y: 0,
      w: 480,
      h: 96,
      config: { type: 'text', text: 'Latest follower', color: '#ffffff' },
    }
    const eventListMedium: Widget = {
      id: 'w-events-med',
      kind: 'events',
      x: 20,
      y: 0,
      w: 360,
      h: 96,
      config: { kinds: ['follow'], max_items: 5, theme: 'molten' },
    }
    const narrowTall: Widget = {
      id: 'w-narrow-tall',
      kind: 'events',
      x: 20,
      y: 0,
      w: 360,
      h: 1080,
      config: { kinds: ['follow'], max_items: 5, theme: 'molten' },
    }
    const tightBelow: Widget = {
      id: 'w-tight-below',
      kind: 'label',
      x: 20,
      y: 0,
      w: 320,
      h: 1000,
      config: { source: 'latest_follower', template: 'Latest: {value}', theme: 'molten' },
    }
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    // 1a. Top-edge Text ("Text: Latest follower") at 240px wide (w=480 * 0.5): must NOT use right-5
    await act(async () =>
      root!.render(
        <Canvas
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [longTextTop] }}
          selected="w-long-top"
          onSelect={vi.fn()}
          onChange={vi.fn()}
          preview={false}
          state={EMPTY_STATE}
          readOnly={false}
          brandLocked={false}
          showDimensionBadge
        />,
      ),
    )
    const longBadge = host.querySelector<HTMLElement>('[data-dimension-badge="w-long-top"]')!
    expect(longBadge.className).not.toContain('right-5')
    expect(longBadge.className).toContain('top-[calc(100%+30px)]')

    // 1b. Top-edge Event list ("Event list") at 180px wide (w=360 * 0.5): must NOT use right-5
    await act(async () =>
      root!.render(
        <Canvas
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [eventListMedium] }}
          selected="w-events-med"
          onSelect={vi.fn()}
          onChange={vi.fn()}
          preview={false}
          state={EMPTY_STATE}
          readOnly={false}
          brandLocked={false}
          showDimensionBadge
        />,
      ),
    )
    const evBadge = host.querySelector<HTMLElement>('[data-dimension-badge="w-events-med"]')!
    expect(evBadge.className).not.toContain('right-5')
    expect(evBadge.className).toContain('top-[calc(100%+30px)]')

    // 2. Full-height narrow top-edge Events ("Event list") at 180px wide: stacks bottom-8 above bottom-1 tag
    await act(async () =>
      root!.render(
        <Canvas
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [narrowTall] }}
          selected="w-narrow-tall"
          onSelect={vi.fn()}
          onChange={vi.fn()}
          preview={false}
          state={EMPTY_STATE}
          readOnly={false}
          brandLocked={false}
          showDimensionBadge
        />,
      ),
    )
    const tallTag = host.querySelector<HTMLElement>('[data-widget-tag="w-narrow-tall"]')!
    const tallBadge = host.querySelector<HTMLElement>('[data-dimension-badge="w-narrow-tall"]')!
    expect(tallTag.className).toContain('bottom-1')
    expect(tallBadge.className).toContain('bottom-8')
    expect(tallBadge.className).toContain('left-1')
    expect(tallBadge.className).not.toContain('bottom-1')

    // 3. Narrow top-edge widget with 40px spaceBelow (28 <= spaceBelow < 58): tag below, badge inside bottom-1
    await act(async () =>
      root!.render(
        <Canvas
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [tightBelow] }}
          selected="w-tight-below"
          onSelect={vi.fn()}
          onChange={vi.fn()}
          preview={false}
          state={EMPTY_STATE}
          readOnly={false}
          brandLocked={false}
          showDimensionBadge
        />,
      ),
    )
    const tightTag = host.querySelector<HTMLElement>('[data-widget-tag="w-tight-below"]')!
    const tightBadge = host.querySelector<HTMLElement>('[data-dimension-badge="w-tight-below"]')!
    expect(tightTag.className).toContain('top-[calc(100%+4px)]')
    expect(tightBadge.className).toContain('bottom-1')
    expect(tightBadge.className).not.toContain('-bottom-6')
  })

  it('defaults Canvas backdrop to checker rather than forcing mixed when no backdrop prop is passed', async () => {
    useLive.setState({
      conn: { client: { request: vi.fn(async () => undefined), mediaUrl } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <Canvas
          layout={{ name: 'Main', width: 1920, height: 1080, widgets: [] }}
          selected={null}
          onSelect={vi.fn()}
          onChange={vi.fn()}
          preview={false}
          state={EMPTY_STATE}
          readOnly={false}
          brandLocked={false}
        />,
      ),
    )
    const canvasSurface = host.querySelector<HTMLElement>('[data-canvas-backdrop]')!
    expect(canvasSurface.dataset.canvasBackdrop).toBe('checker')
  })
})
