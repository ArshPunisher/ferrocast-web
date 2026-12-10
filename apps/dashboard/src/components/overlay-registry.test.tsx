import { act, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ConfirmDialog,
  Dialog,
  InfoTip,
  PopoverSurface,
  Sheet,
  Toaster,
  collectPreviewHoles,
  currentToasts,
  dismissToast,
  findUnregisteredPreviewOverlays,
  getPreviewOverlays,
  notifyPreviewOverlays,
  registerPreviewHole,
  resetPreviewOverlayRegistry,
  subscribePreviewOverlays,
  toast,
} from '@ferrocast/ui'
import { NO_PRO_FEATURES, type ProView } from '@ferrocast/api'
import { SidebarAccount } from './account/parts'
import { ProUnlock } from './pro/ProUnlock'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  }) as DOMRect

let root: Root | null = null

beforeEach(() => {
  resetPreviewOverlayRegistry()
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280)
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800)
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

afterEach(async () => {
  for (const t of currentToasts()) dismissToast(t.id)
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  resetPreviewOverlayRegistry()
  vi.restoreAllMocks()
})

describe('PopoverSurface', () => {
  it('mounts only when open, portals into document.body or enclosing dialog, and registers in PreviewOverlayRegistry', async () => {
    const onClose = vi.fn()
    function Host({ insideDialog = false }: { insideDialog?: boolean }) {
      const [open, setOpen] = useState(false)
      const [dlgOpen, setDlgOpen] = useState(insideDialog)
      const btn = useRef<HTMLButtonElement>(null)
      const content = (
        <>
          <button ref={btn} type="button" onClick={() => setOpen((o) => !o)}>
            Open pop
          </button>
          <PopoverSurface
            open={open}
            onClose={() => {
              onClose()
              setOpen(false)
            }}
            anchorRef={btn}
            role="menu"
            aria-label="Test pop"
          >
            <button type="button" role="menuitem">
              Action
            </button>
          </PopoverSurface>
        </>
      )
      return insideDialog ? (
        <Dialog open={dlgOpen} onClose={() => setDlgOpen(false)} title="Box">
          {content}
        </Dialog>
      ) : (
        <div className="overflow-hidden">{content}</div>
      )
    }

    const container = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
    await act(async () => root!.render(<Host />))

    // Never mounted while closed.
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(getPreviewOverlays()).toHaveLength(0)

    const trigger = container.querySelector('button')!
    trigger.getBoundingClientRect = () => rect(200, 120, 80, 32)
    await act(async () => trigger.click())

    const pop = document.body.querySelector('[role="menu"][aria-label="Test pop"]') as HTMLElement
    expect(pop).toBeTruthy()
    expect(pop.parentElement).toBe(document.body)
    expect(pop.hasAttribute('data-over-preview')).toBe(true)
    expect(pop.style.visibility).toBe('')
    expect(getPreviewOverlays().some((e) => e.target === pop)).toBe(true)

    // Inside a <dialog>, portals directly into <dialog> (top layer, escaping panel overflow-hidden).
    await act(async () => root!.render(<Host key="dlg" insideDialog />))
    const dlg = document.querySelector('dialog[open]')!
    const dlgTrigger = [...dlg.querySelectorAll('button')].find(
      (b) => b.textContent === 'Open pop',
    )!
    dlgTrigger.getBoundingClientRect = () => rect(400, 260, 80, 32)
    await act(async () => dlgTrigger.click())

    const dlgPop = dlg.querySelector('[role="menu"][aria-label="Test pop"]') as HTMLElement
    expect(dlgPop).toBeTruthy()
    expect(dlgPop.parentElement).toBe(dlg)

    // Escape closes the popover without closing the enclosing dialog.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(dlg.querySelector('[role="menu"]')).toBeNull()
    expect(dlg.hasAttribute('open')).toBe(true)
  })
})

describe('InfoTip overlay registry and reposition (M8 regression)', () => {
  it('registers in PreviewOverlayRegistry when open, hides no phantom hole before layout, and notifies on resize', async () => {
    const stage = document.body.appendChild(document.createElement('div'))
    stage.setAttribute('data-stage-bg', '')
    stage.getBoundingClientRect = () => rect(0, 0, 1200, 700)

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <InfoTip label="Help">
          <span>Helpful explanation</span>
        </InfoTip>,
      ),
    )

    const btn = host.querySelector('button[aria-label="Help"]') as HTMLButtonElement
    btn.getBoundingClientRect = () => rect(300, 200, 24, 24)

    const notifications: number[] = []
    const unsub = subscribePreviewOverlays(() => notifications.push(1))

    await act(async () => btn.click())

    const tip = document.body.querySelector('[data-over-preview]') as HTMLElement
    expect(tip).toBeTruthy()
    tip.getBoundingClientRect = () => rect(220, 230, 180, 48)
    notifyPreviewOverlays()

    // InfoTip must be registered in PreviewOverlayRegistry (fails before M8 fix!).
    expect(getPreviewOverlays().some((e) => e.target === tip)).toBe(true)
    expect(notifications.length).toBeGreaterThanOrEqual(1)
    expect(collectPreviewHoles(rect(0, 0, 1200, 700))).toEqual([
      { x: 219, y: 229, w: 182, h: 50, r: 0 },
    ])

    // Escape closes InfoTip.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(getPreviewOverlays()).toHaveLength(0)
    unsub()
  })
})

describe('Dialog, Sheet, and Toaster overlay registration', () => {
  it('registers open Dialog, Sheet, and Toast panels so none overlap stage unregistered', async () => {
    const stage = document.body.appendChild(document.createElement('div'))
    stage.setAttribute('data-stage-bg', '')
    stage.getBoundingClientRect = () => rect(0, 0, 1200, 700)

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <>
          <Dialog open onClose={() => undefined} title="Test Dialog">
            Body
          </Dialog>
          <Sheet open onClose={() => undefined} title="Test Sheet">
            Drawer
          </Sheet>
          <Toaster />
        </>,
      ),
    )

    await act(async () => {
      toast({ tone: 'info', message: 'Saved changes' })
    })

    const overlays = getPreviewOverlays()
    // Dialog panel + Sheet panel + Toast card = 3 registered overlays.
    expect(overlays.length).toBeGreaterThanOrEqual(3)

    // Mock bounding boxes over the stage and ensure zero unregistered overlays are reported.
    for (const entry of overlays) {
      const el = entry.target as HTMLElement
      el.getBoundingClientRect = () => rect(100, 100, 300, 200)
    }
    expect(findUnregisteredPreviewOverlays(stage)).toEqual([])
  })
})

describe('SidebarAccount menu portal and containment (M6 regression)', () => {
  it('portals out of clipped sidebar footer, clamps maxHeight, and registers in PreviewOverlayRegistry', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <div data-testid="sidebar-foot" className="overflow-hidden">
          <SidebarAccount
            view={{
              state: 'signed_in',
              account: {
                id: 'u1',
                email: 'nova@example.com',
                name: 'Nova',
                avatar_url: null,
                created_at: 1,
                providers: ['google'],
              },
              pro: null,
            }}
            pro={false}
            planLine={null}
            utils={{
              openInBrowser: null,
              theme: 'dark',
              toggleTheme: () => undefined,
              themePref: 'dark',
              setThemePref: () => undefined,
            }}
          />
        </div>,
      ),
    )

    const foot = host.querySelector('[data-testid="sidebar-foot"]')!
    const btn = foot.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement
    btn.getBoundingClientRect = () => rect(12, 740, 210, 48)

    await act(async () => btn.click())

    const menu = document.body.querySelector('[role="menu"][aria-label="Account"]') as HTMLElement
    expect(menu).toBeTruthy()
    expect(menu.parentElement).toBe(document.body)
    expect(foot.contains(menu)).toBe(false)
    expect(parseFloat(menu.style.maxHeight)).toBeGreaterThan(0)
    expect(parseFloat(menu.style.maxHeight)).toBeLessThanOrEqual(740)
    expect(getPreviewOverlays().some((e) => e.target === menu)).toBe(true)

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('[role="menu"][aria-label="Account"]')).toBeNull()
  })
})

describe('A raw <dialog> registered as a preview hole', () => {
  it('cuts a hole when it is the panel, none when it only holds a window-sized backdrop', () => {
    const panel = document.body.appendChild(document.createElement('dialog'))
    panel.setAttribute('open', '')
    panel.getBoundingClientRect = () => rect(300, 100, 600, 400)
    const off = registerPreviewHole('raw-panel', panel)
    expect(collectPreviewHoles(rect(0, 0, 1200, 700))).toHaveLength(1)
    off()

    panel.getBoundingClientRect = () => rect(0, 0, window.innerWidth, window.innerHeight)
    const off2 = registerPreviewHole('raw-backdrop', panel)
    expect(collectPreviewHoles(rect(0, 0, 1200, 700))).toEqual([])
    off2()
  })
})

describe('ProUnlock overlay registration', () => {
  it('registers ProUnlock dialog panel in PreviewOverlayRegistry and marks data-over-preview', async () => {
    localStorage.clear()
    const stage = document.body.appendChild(document.createElement('div'))
    stage.setAttribute('data-stage-bg', '')
    stage.getBoundingClientRect = () => rect(0, 0, 1200, 700)

    const pro: ProView = {
      active: true,
      pro: true,
      status: 'active',
      plan: 'monthly',
      subscription_id: 'sub_1',
      current_end: null,
      access_until: null,
      cancel_at_period_end: false,
      refunded: false,
      installs: 1,
      sales_open: true,
      prices: null,
      checked_at: 0,
      stale: false,
      offline_grace_days: 7,
      launch_note: '',
      warning: null,
      features: { ...NO_PRO_FEATURES },
      quotas: {},
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<ProUnlock pro={pro} />))

    const panel = document.body.querySelector(
      '[data-testid="pro-unlock"] > [data-over-preview]',
    ) as HTMLElement | null
    expect(panel).toBeTruthy()
    expect(getPreviewOverlays().some((e) => e.target === panel)).toBe(true)
  })
})

describe('Dynamic overlay resize holes, opacity-only entrance, and InfoTip bounds/a11y (F1, F6, F14)', () => {
  it('notifies PreviewOverlayRegistry via shared ResizeObserver when Dialog or ToastCard grows dynamically and uses opacity-only entrance', async () => {
    const roCallbacks: Array<() => void> = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          roCallbacks.push(cb)
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <>
          <Dialog open onClose={() => undefined} title="Dynamic Dialog">
            <div>Initial skeleton</div>
          </Dialog>
          <ConfirmDialog
            open
            onClose={() => undefined}
            title="Confirm"
            confirm="Yes"
            onConfirm={() => undefined}
          />
          <Sheet open onClose={() => undefined} title="Sheet">
            Body
          </Sheet>
          <Toaster />
        </>,
      ),
    )

    await act(async () => {
      toast({ tone: 'info', message: 'Check this', detail: 'Expanded detail text' })
    })

    // None of Dialog, ConfirmDialog, Sheet, or ToastCard should start with layout-shifting scale/translate transforms.
    const overlayPanels = [...document.body.querySelectorAll<HTMLElement>('[data-over-preview]')]
    expect(overlayPanels.length).toBeGreaterThanOrEqual(4)
    for (const p of overlayPanels) {
      expect(p.style.transform).toBe('')
    }

    const notifications: number[] = []
    const unsub = subscribePreviewOverlays(() => notifications.push(1))
    expect(roCallbacks.length).toBeGreaterThan(0)

    await act(async () => {
      for (const cb of roCallbacks) cb()
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    })
    expect(notifications.length).toBeGreaterThanOrEqual(1)
    unsub()
  })

  it('does not crush InfoTip height inside a short [data-over-preview] Dialog panel', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <Dialog open compact onClose={() => undefined} title="Turn the Studio off?">
          <p>
            Everything stops too{' '}
            <InfoTip label="More details">
              The replay buffer, virtual camera and NDI stop as well.
            </InfoTip>
          </p>
        </Dialog>,
      ),
    )

    const dlg = document.querySelector('dialog[open]')!
    const innerCard = dlg.querySelector('[data-over-preview]') as HTMLElement
    // Short 180px dialog card near center (310..490).
    innerCard.getBoundingClientRect = () => rect(460, 310, 360, 180)
    const infoBtn = dlg.querySelector('button[aria-label="More details"]') as HTMLButtonElement
    // Trigger sits near bottom of card (y=445..469): only 13px left inside card, plenty in viewport!
    infoBtn.getBoundingClientRect = () => rect(620, 445, 24, 24)

    await act(async () => infoBtn.click())

    const tip = dlg.querySelector('[role="tooltip"]') as HTMLElement
    expect(tip).toBeTruthy()
    // Should use dialog viewport space (~317px below or ~431px above), NOT be crushed to <=20px inside the card!
    expect(parseFloat(tip.style.maxHeight)).toBeGreaterThan(100)
  })

  it('avoids sr-only focus traps and aria-hidden violations for InfoTip links and closes on bubble blur', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <InfoTip label="Learn more">
          See <a href="#docs">documentation</a> for details.
        </InfoTip>,
      ),
    )

    // Closed sr-only text must not contain interactive links (no hidden tab stops).
    expect(host.querySelector('.sr-only a')).toBeNull()
    expect(host.querySelector('.sr-only')?.textContent).toContain('documentation')

    const btn = host.querySelector('button[aria-label="Learn more"]') as HTMLButtonElement
    btn.getBoundingClientRect = () => rect(200, 200, 24, 24)
    await act(async () => btn.click())

    const bubble = document.body.querySelector('[data-over-preview]') as HTMLElement
    expect(bubble).toBeTruthy()
    expect(bubble.getAttribute('aria-hidden')).toBeNull()

    const link = bubble.querySelector('a') as HTMLAnchorElement
    expect(link).toBeTruthy()

    const outside = document.body.appendChild(document.createElement('button'))
    outside.textContent = 'Outside'
    vi.useFakeTimers()
    link.focus()
    await act(async () => {
      outside.focus()
      link.dispatchEvent(new FocusEvent('focusout', { relatedTarget: outside, bubbles: true }))
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(document.body.querySelector('[data-over-preview]')).toBeNull()
    vi.useRealTimers()
  })

  it('ignores hover on outside InfoTips while another PopoverSurface is open, without blocking inside or unpinned tips', async () => {
    function hoverMouse(el: Element) {
      const ev = new MouseEvent('pointerover', { bubbles: true })
      Object.defineProperty(ev, 'pointerType', { value: 'mouse' })
      el.dispatchEvent(ev)
    }

    function Host() {
      const [panelOpen, setPanelOpen] = useState(false)
      const anchorRef = useRef<HTMLButtonElement>(null)
      return (
        <>
          <button ref={anchorRef} type="button" onClick={() => setPanelOpen(true)}>
            More tools
          </button>
          <InfoTip label="Outside tip">Outside text</InfoTip>
          <InfoTip label="Second tip">Second text</InfoTip>
          <PopoverSurface
            open={panelOpen}
            onClose={() => setPanelOpen(false)}
            anchorRef={anchorRef}
            anchorRect={rect(300, 100, 80, 32)}
            role="group"
            aria-label="More tools"
          >
            <InfoTip label="Inside tip">Inside text</InfoTip>
          </PopoverSurface>
        </>
      )
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Host />))

    const openBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === 'More tools',
    )!
    const outsideBtn = host.querySelector('button[aria-label="Outside tip"]') as HTMLButtonElement
    const secondBtn = host.querySelector('button[aria-label="Second tip"]') as HTMLButtonElement
    outsideBtn.getBoundingClientRect = () => rect(400, 300, 24, 24)
    secondBtn.getBoundingClientRect = () => rect(450, 300, 24, 24)

    await act(async () => openBtn.click())
    const panel = document.body.querySelector('[role="group"][aria-label="More tools"]')!
    expect(panel).toBeTruthy()

    // Background InfoTip hover while More tools is open must NOT open or hijack Escape.
    await act(async () => hoverMouse(outsideBtn))
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull()

    // Hovering an InfoTip INSIDE the open PopoverSurface still works and closes first on Escape.
    const insideBtn = panel.querySelector('button[aria-label="Inside tip"]') as HTMLButtonElement
    insideBtn.getBoundingClientRect = () => rect(320, 140, 24, 24)
    await act(async () => hoverMouse(insideBtn))
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain('Inside text')

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull()
    expect(document.body.querySelector('[role="group"][aria-label="More tools"]')).toBeTruthy()

    // Hovering outside again still stays suppressed, so Escape closes More tools.
    await act(async () => hoverMouse(outsideBtn))
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull()
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('[role="group"][aria-label="More tools"]')).toBeNull()

    // With no blocking popover open, hovering between unpinned InfoTips works, while a pinned InfoTip blocks background hover.
    await act(async () => hoverMouse(outsideBtn))
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain('Outside text')
    await act(async () => hoverMouse(secondBtn))
    expect(document.body.querySelectorAll('[role="tooltip"]').length).toBe(2)

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await act(async () => outsideBtn.click())
    await act(async () => hoverMouse(secondBtn))
    expect(document.body.querySelectorAll('[role="tooltip"]').length).toBe(1)
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain('Outside text')

    // Clean up pinned tooltip before testing submenu InfoTip hover.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    // Hovering an InfoTip inside a root-owned dismissible=false submenu still works.
    function SubmenuHost() {
      const rootBtn = useRef<HTMLButtonElement>(null)
      const itemRef = useRef<HTMLButtonElement>(null)
      return (
        <>
          <button ref={rootBtn} type="button">
            Open root
          </button>
          <PopoverSurface
            open
            onClose={() => undefined}
            anchorRef={rootBtn}
            anchorRect={rect(100, 100, 80, 32)}
            role="menu"
          >
            <button ref={itemRef} type="button" role="menuitem">
              Parent item
            </button>
          </PopoverSurface>
          <PopoverSurface
            open
            dismissible={false}
            onClose={() => undefined}
            anchorRef={itemRef}
            anchorRect={rect(220, 100, 120, 48)}
            role="menu"
          >
            <InfoTip label="Submenu tip">Submenu text</InfoTip>
          </PopoverSurface>
        </>
      )
    }

    await act(async () => root!.render(<SubmenuHost />))
    const subTipBtn = document.body.querySelector(
      'button[aria-label="Submenu tip"]',
    ) as HTMLButtonElement
    subTipBtn.getBoundingClientRect = () => rect(240, 110, 24, 24)
    await act(async () => hoverMouse(subTipBtn))
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain('Submenu text')
  })
})

describe('Dialog focus and toasts (shared lifecycle)', () => {
  it('gives focus back to the button that opened it, by Escape or a button, and when removed', async () => {
    function Host({ mounted = true }: { mounted?: boolean }) {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button id="opener" onClick={() => setOpen(true)}>
            Open
          </button>
          {mounted && (
            <Dialog open={open} onClose={() => setOpen(false)} title="Box">
              <input data-autofocus aria-label="Name" />
            </Dialog>
          )}
        </>
      )
    }
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Host />))
    const opener = document.getElementById('opener') as HTMLButtonElement
    opener.focus()
    await act(async () => opener.click())
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Name')
    // Escape asks the dialog to cancel; the dialog is closed by its owner.
    await act(async () => {
      document
        .querySelector('dialog[open]')!
        .dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect(document.activeElement).toBe(opener)
    // Opened again and removed from the page while open: focus still comes back.
    await act(async () => opener.click())
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Name')
    await act(async () => root!.render(<Host mounted={false} />))
    expect(document.activeElement).toBe(opener)
  })

  it('puts the notifications above a dialog that opens while a toast is showing', async () => {
    const shown = vi.fn()
    const hidden = vi.fn()
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>
    const prev = { show: proto.showPopover, hide: proto.hidePopover }
    proto.showPopover = function (this: HTMLElement) {
      shown()
      this.setAttribute('data-popover-open', '')
    }
    proto.hidePopover = function (this: HTMLElement) {
      hidden()
      this.removeAttribute('data-popover-open')
    }
    const realMatches = Element.prototype.matches
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      sel: string,
    ) {
      return sel === ':popover-open'
        ? this.hasAttribute('data-popover-open')
        : realMatches.call(this, sel)
    })
    try {
      function Host() {
        const [open, setOpen] = useState(false)
        return (
          <>
            <Toaster />
            <button id="o" onClick={() => setOpen(true)}>
              Open
            </button>
            <Dialog open={open} onClose={() => setOpen(false)} title="Box">
              <p>Hi</p>
            </Dialog>
          </>
        )
      }
      const host = document.body.appendChild(document.createElement('div'))
      root = createRoot(host)
      await act(async () => root!.render(<Host />))
      await act(async () => {
        toast({ tone: 'ok', message: 'Panic mode is on' })
      })
      const before = shown.mock.calls.length
      await act(async () => document.getElementById('o')!.click())
      // The toasts were hidden and shown again after the dialog's backdrop went up.
      expect(shown.mock.calls.length).toBeGreaterThan(before)
      expect(hidden).toHaveBeenCalled()
    } finally {
      proto.showPopover = prev.show
      proto.hidePopover = prev.hide
    }
  })
})
