import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useLive } from '../lib/store'
import { Shell } from './Shell'

vi.mock('motion/react', async () => {
  const { createContext, createElement, Fragment } = await import('react')
  return {
    AnimatePresence: ({ children }: { children: unknown }) =>
      createElement(Fragment, null, children as never),
    MotionConfigContext: createContext({ reducedMotion: 'user' }),
    useReducedMotion: () => false,
    motion: {
      div: ({
        children,
        role,
        className,
      }: {
        children: unknown
        role?: string
        className?: string
      }) => createElement('div', { role, className }, children as never),
      span: ({ children, className }: { children?: unknown; className?: string }) =>
        createElement('span', { className }, children as never),
      button: ({
        children,
        className,
        onClick,
        type,
      }: {
        children?: unknown
        className?: string
        onClick?: () => void
        type?: 'button'
      }) => createElement('button', { className, onClick, type }, children as never),
    },
  }
})

let root: Root | null = null
let roCallbacks: Array<() => void> = []

describe('Shell --fc-top and --fc-banners measurement', () => {
  beforeEach(() => {
    roCallbacks = []
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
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
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      constructor(cb: () => void) {
        roCallbacks.push(cb)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    document.documentElement.style.removeProperty('--fc-top')
    document.documentElement.style.removeProperty('--fc-banners')
    useLive.setState({ conn: null, notices: [], status: null, remote: null })
    vi.restoreAllMocks()
  })

  it('renders no header banner area for engine notices, and measures --fc-banners only for Safe Mode', async () => {
    const client = {
      request: vi.fn(async () => null),
      settings: vi.fn(async () => ({ theme: 'dark' })),
      account: vi.fn(async () => ({ state: 'off' })),
      proStatus: vi.fn(async () => null),
      updates: vi.fn(async () => null),
    }
    useLive.setState({
      conn: { client, mode: 'demo' } as never,
      notices: [
        {
          id: 1,
          at: 0,
          level: 'warn',
          message: 'OBS disconnected',
        },
      ],
    })

    const origRect = HTMLElement.prototype.getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.tagName === 'HEADER') {
        return {
          width: 1200,
          height: 57,
          top: 0,
          left: 0,
          bottom: 57,
          right: 1200,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }
      }
      if (this.dataset.bannersWrap === 'true') {
        const hasBanner = this.childElementCount > 0
        const h = hasBanner ? 44 : 0
        return {
          width: 1200,
          height: h,
          top: 57,
          left: 0,
          bottom: 57 + h,
          right: 1200,
          x: 0,
          y: 57,
          toJSON: () => ({}),
        }
      }
      return origRect.call(this)
    })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <Shell demo={true}>
          <div>Child</div>
        </Shell>,
      )
    })

    expect(document.documentElement.style.getPropertyValue('--fc-top')).toBe('57px')
    expect(host.querySelector('[data-banners-wrap="true"]')).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--fc-banners')).toBe('')
    expect(host.textContent).not.toContain('OBS disconnected')

    await act(async () => {
      useLive.setState({
        status: {
          version: '3.8.6',
          port: 0,
          live: { twitch: false, youtube: false, kick: false },
          connectors: {} as never,
          setup_done: true,
          safe_mode: {
            unclean_exit: true,
            active: true,
            offer: false,
            collection_pending: false,
            plugins_disabled: true,
            vsts_disabled: false,
            auto_start_disabled: false,
          },
        },
      })
    })
    expect(host.querySelector('[data-banners-wrap="true"]')).not.toBeNull()
    expect(document.documentElement.style.getPropertyValue('--fc-banners')).toBe('44px')

    await act(async () => {
      useLive.setState({ status: null })
    })
    expect(host.querySelector('[data-banners-wrap="true"]')).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--fc-banners')).toBe('')
  })

  it('coalesces ResizeObserver bursts into one rAF and skips redundant setProperty writes', async () => {
    let bannerHeight = 44
    const client = {
      request: vi.fn(async () => null),
      settings: vi.fn(async () => ({ theme: 'dark' })),
      account: vi.fn(async () => ({ state: 'off' })),
      proStatus: vi.fn(async () => null),
      updates: vi.fn(async () => null),
    }
    useLive.setState({
      conn: { client, mode: 'demo' } as never,
      status: {
        version: '3.8.6',
        port: 0,
        live: { twitch: false, youtube: false, kick: false },
        connectors: {} as never,
        setup_done: true,
        safe_mode: {
          unclean_exit: true,
          active: true,
          offer: false,
          collection_pending: false,
          plugins_disabled: true,
          vsts_disabled: false,
          auto_start_disabled: false,
        },
      },
    })
    const origRect = HTMLElement.prototype.getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.tagName === 'HEADER') {
        return { height: 57, width: 1280, top: 0, left: 0, right: 1280, bottom: 57 } as DOMRect
      }
      if (this.dataset.bannersWrap === 'true') {
        return {
          height: bannerHeight,
          width: 1280,
          top: 57,
          left: 0,
          right: 1280,
          bottom: 57 + bannerHeight,
        } as DOMRect
      }
      return origRect.call(this)
    })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <Shell demo={true}>
          <div>Child</div>
        </Shell>,
      )
    })

    const setProp = vi.spyOn(document.documentElement.style, 'setProperty')

    // Unchanged height across repeated ResizeObserver notifications writes zero CSS vars.
    await act(async () => {
      for (let i = 0; i < 4; i++) {
        for (const cb of roCallbacks) cb()
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    })
    const unchangedCalls = setProp.mock.calls.filter(([name]) => name === '--fc-banners')
    expect(unchangedCalls).toHaveLength(0)

    // Multiple callbacks in a single frame with a changed height coalesce to one write.
    bannerHeight = 64
    await act(async () => {
      for (let i = 0; i < 4; i++) {
        for (const cb of roCallbacks) cb()
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    })
    const changedCalls = setProp.mock.calls.filter(([name]) => name === '--fc-banners')
    expect(changedCalls).toEqual([['--fc-banners', '64px']])
  })

  it('disables sidebar width and padding transitions on Studio while preserving slide elsewhere', async () => {
    const client = {
      request: vi.fn(async () => null),
      settings: vi.fn(async () => ({ theme: 'dark' })),
      account: vi.fn(async () => ({ state: 'off' })),
      proStatus: vi.fn(async () => null),
      updates: vi.fn(async () => null),
    }
    useLive.setState({
      conn: { client, mode: 'demo' } as never,
      notices: [],
    })
    window.location.hash = '#/studio'
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <Shell demo={true}>
          <div>Child</div>
        </Shell>,
      )
    })

    const aside = () => host.querySelector<HTMLElement>('aside[aria-label="Sidebar"]')!
    const col = () => host.querySelector<HTMLElement>('.fc-shell-col')!
    expect(aside().className).not.toContain('duration-300')
    expect(aside().className).not.toContain('transition-[width]')
    expect(col()).not.toBeNull()
    expect(col().className).not.toContain('duration-300')
    expect(col().className).not.toContain('transition-[padding]')

    await act(async () => {
      window.location.hash = '#/'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(aside().className).toContain('duration-300')
    expect(aside().className).toContain('transition-[width]')
    expect(col().className).toContain('duration-300')
    expect(col().className).toContain('transition-[padding]')

    window.location.hash = ''
  })
})

describe('Shell mobile More bottom sheet', () => {
  const origShowModal = HTMLDialogElement.prototype.showModal
  const origClose = HTMLDialogElement.prototype.close
  const origMatchMedia = window.matchMedia
  const origScrollTo = window.scrollTo

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    document.documentElement.dataset.reduceMotion = 'true'
    window.scrollTo = (() => {}) as typeof window.scrollTo
    window.matchMedia = ((q: string) => ({
      matches: q.includes('max-width') && !q.includes('min-width') ? true : false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.open = true
    }
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.open = false
    }
    window.location.hash = '#/chat'
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    delete document.documentElement.dataset.reduceMotion
    window.location.hash = ''
    window.matchMedia = origMatchMedia
    window.scrollTo = origScrollTo
    HTMLDialogElement.prototype.showModal = origShowModal
    HTMLDialogElement.prototype.close = origClose
    useLive.setState({ conn: null, notices: [], status: null, remote: null })
    vi.restoreAllMocks()
  })

  function setupDemoShell(opts?: { updateReady?: boolean }) {
    const client = {
      request: vi.fn(async () => null),
      may: vi.fn(() => true),
      settings: vi.fn(async () => ({ theme: 'dark' })),
      account: vi.fn(async () => ({
        state: 'signed_in',
        account: { name: 'Ari Test', handle: '@ari', avatar_url: null },
        pro: { active: true, tier: 'pro' },
      })),
      proStatus: vi.fn(async () => ({ active: true, features: { history: true } })),
      updates: vi.fn(async () => ({
        current: '2.0.0',
        latest: opts?.updateReady ? '2.1.0' : '2.0.0',
        channel: 'stable',
        blocked_while_live: false,
        notes_url: null,
        notes: opts?.updateReady ? 'New features' : null,
        can_install: true,
        checked_at: 1,
      })),
    }
    useLive.setState({
      conn: { client, mode: 'local' } as never,
      notices: [],
      // The Update item reads the store, not client.updates().
      update: opts?.updateReady
        ? {
            current: '2.0.0',
            latest: '2.1.0',
            channel: 'stable',
            blocked_while_live: false,
            notes_url: null,
            can_install: true,
          }
        : null,
    })
    return client
  }

  it('opens a slim bottom sheet with 3-column tiles, divided utility rows, no close X, and restores focus', async () => {
    setupDemoShell()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <Shell demo={false}>
          <div>Child</div>
        </Shell>,
      )
      await Promise.resolve()
      await Promise.resolve()
    })

    const moreBtn = host.querySelector<HTMLButtonElement>('nav[aria-label="Main"] button')!
    expect(moreBtn).not.toBeNull()
    expect(moreBtn.textContent).toContain('More')

    await act(async () => {
      moreBtn.click()
    })

    const dialog = host.querySelector<HTMLDialogElement>('dialog[aria-label="More"]')!
    expect(dialog.open).toBe(true)
    expect(dialog.querySelector('[data-sheet-handle]')).not.toBeNull()
    expect(dialog.querySelector('h2')?.textContent).toBe('More')
    expect(dialog.querySelector('button[aria-label="Close"]')).toBeNull()

    const grid = dialog.querySelector('nav[aria-label="More"] > div.grid')!
    expect(grid.className).toContain('grid-cols-3')
    const tiles = [...grid.querySelectorAll('a')]
    expect(tiles.length).toBeGreaterThan(2)
    expect(tiles[0]!.className).toContain('h-[76px]')
    expect(tiles[0]!.className).toContain('rounded-[14px]')

    // Visit an item that lives in More (Settings) so the active tile highlights without a left border.
    await act(async () => {
      window.location.hash = '#/settings'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await act(async () => {
      moreBtn.click()
    })
    const activeTile = dialog.querySelector<HTMLAnchorElement>('a[aria-current="page"]')!
    expect(activeTile).not.toBeNull()
    expect(activeTile.className).not.toContain('border-l')

    const group = dialog.querySelector('div.divide-y')!
    expect(group).not.toBeNull()
    const themeSwitch = group.querySelector<HTMLButtonElement>('button[role="switch"]')!
    expect(themeSwitch.textContent).toContain('Dark theme')
    expect(themeSwitch.className).toContain('min-h-12')

    const panel = dialog.querySelector<HTMLDivElement>('[tabindex="-1"]')!
    expect(document.activeElement).toBe(panel)

    // Cancel (Escape) closes and restores focus to More button.
    const focusSpy = vi.spyOn(moreBtn, 'focus')
    await act(async () => {
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect(dialog.open).toBe(false)
    expect(focusSpy).toHaveBeenCalled()
  })

  it('traps Tab inside the More sheet and closes More before opening Update', async () => {
    setupDemoShell({ updateReady: true })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <Shell demo={false}>
          <div>Child</div>
        </Shell>,
      )
    })

    const moreBtn = host.querySelector<HTMLButtonElement>('nav[aria-label="Main"] button')!
    await act(async () => {
      moreBtn.click()
    })
    // The app's own update fetch goes through the stubbed request (null): set the store after it.
    await act(async () => {
      await Promise.resolve()
      useLive.setState({
        update: {
          current: '2.0.0',
          latest: '2.1.0',
          channel: 'stable',
          blocked_while_live: false,
          notes_url: null,
          can_install: true,
        },
      })
    })

    const dialog = host.querySelector<HTMLDialogElement>('dialog[aria-label="More"]')!
    const focusables = [
      ...dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((el) => el.getAttribute('tabindex') !== '-1')
    expect(focusables.length).toBeGreaterThan(1)

    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    last.focus()
    expect(document.activeElement).toBe(last)

    await act(async () => {
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
      )
    })
    expect(document.activeElement).toBe(first)

    await act(async () => {
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Tab',
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    expect(document.activeElement).toBe(last)

    const updateBtn = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      /update/i.test(b.textContent ?? ''),
    )
    expect(updateBtn).toBeDefined()
    await act(async () => {
      updateBtn!.click()
    })
    expect(dialog.open).toBe(false)
  })
})
