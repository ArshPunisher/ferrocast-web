import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BUILTINS } from '@ferrocast/designs'
import {
  newAlertDesign,
  type Overlay,
  type StoreInstalledItem,
  type ThemeDesign,
} from '@ferrocast/api'
import { useLive } from '../../lib/store'
import { Designs } from '../../screens/Designs'
import { ThemeCard } from './gallery'

vi.mock('./previews', () => ({
  ScenePreview: ({ design, live }: { design: { id: string }; live?: boolean }) => (
    <div data-testid={`scene-preview-${design.id}`} data-live={String(!!live)} />
  ),
  WidgetPreview: () => <div data-testid="widget-preview" />,
  useSampleState: () => ({ events: [], chat: [], links: null, labels: null }),
}))

vi.mock('./DesignStage', () => ({
  DesignStage: ({ label }: { label?: string }) => <div data-testid="design-stage">{label}</div>,
}))

vi.mock('../../lib/picture', () => ({
  useUsesObs: () => false,
}))

const lofi = BUILTINS.find(
  (d): d is ThemeDesign => d.kind === 'theme' && d.id === 'builtin.lofi-loft',
)!
if (!lofi) throw new Error('expected builtin.lofi-loft')

let root: Root | null = null

function dispatchPointer(el: Element, type: 'pointerover' | 'pointerout', pointerType = 'mouse') {
  const ev = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(ev, 'pointerType', { value: pointerType })
  el.dispatchEvent(ev)
}

async function flushMicrotasks() {
  await act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve()
  })
}

beforeEach(() => {
  vi.useFakeTimers()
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
  ;(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

afterEach(async () => {
  if (root) {
    const r = root
    root = null
    await act(async () => r.unmount())
  }
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
  vi.useRealTimers()
})

describe('ThemeCard paused preview', () => {
  it('plays on mouse hover and pauses when paused is true behind an open dialog', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const render = async (paused?: boolean) => {
      await act(async () => {
        root!.render(<ThemeCard theme={lofi} paused={paused} onOpen={vi.fn()} onUse={vi.fn()} />)
      })
    }

    await render(false)
    const card = host.querySelector('article')!
    const preview = () => host.querySelector(`[data-testid="scene-preview-${lofi.id}"]`)!

    expect(preview().getAttribute('data-live')).toBe('false')

    // Touch hover does not start live preview.
    await act(async () => dispatchPointer(card, 'pointerover', 'touch'))
    expect(preview().getAttribute('data-live')).toBe('false')

    // Mouse hover starts live preview.
    await act(async () => dispatchPointer(card, 'pointerover', 'mouse'))
    expect(preview().getAttribute('data-live')).toBe('true')

    // Opening a dialog sets paused: the card stops playing while still hovered.
    await render(true)
    expect(preview().getAttribute('data-live')).toBe('false')

    // Closing the dialog unpauses: still hovered, it plays again.
    await render(false)
    expect(preview().getAttribute('data-live')).toBe('true')

    // Leaving stops playing.
    await act(async () => dispatchPointer(card, 'pointerout', 'mouse'))
    expect(preview().getAttribute('data-live')).toBe('false')
  })

  it('pauses theme cards in the Themes screen when Preview or Use theme opens a dialog', async () => {
    const client = {
      designs: vi.fn().mockResolvedValue([lofi]),
      activeAlertDesign: vi.fn().mockResolvedValue({ design_id: null }),
      overlays: vi.fn(async () => [] as Overlay[]),
      request: vi.fn(async (method: string, path: string) => {
        if (method === 'GET') {
          // An empty Store: the Themes library reads it beside the built-ins.
          if (path.startsWith('/api/v1/store/catalog'))
            return {
              version: 1,
              generated_at: 0,
              fetched_at: 0,
              stale: false,
              creators: [],
              items: [],
              installed: [],
              last_undo: null,
              warnings: [],
            }
          if (path === '/api/v1/store/installed') return { installed: [], last_undo: null }
          if (path === '/api/v1/studio/engine') return { running: false }
          if (path === '/api/v1/studio/engine/scenes') return { current: 'Main', scenes: [] }
          if (path === '/api/v1/studio/engine/kinds') return { inputs: [] }
          if (path === '/api/v1/studio/engine/sources') return []
        }
        return undefined
      }),
    }
    useLive.setState({ conn: { client } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<Designs tab="themes" />)
    })
    await flushMicrotasks()

    // The library's cards show a still of the theme; the one under the pointer plays its scene.
    const gridCard = host.querySelector<HTMLElement>(
      `article[aria-labelledby="lib-design_${lofi.id.replace(/[^a-z0-9_-]/gi, '_')}"]`,
    )!
    expect(gridCard).toBeTruthy()
    const gridPreview = () => gridCard.querySelector(`[data-testid="scene-preview-${lofi.id}"]`)
    expect(gridPreview()?.getAttribute('data-live')).toBe('false')

    await act(async () => dispatchPointer(gridCard, 'pointerover', 'mouse'))
    expect(gridPreview()?.getAttribute('data-live')).toBe('true')

    // Open Preview sheet dialog: ThemeCard preview behind it pauses.
    const previewBtn = [...gridCard.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Preview',
    )!
    await act(async () => previewBtn.click())
    await flushMicrotasks()
    expect(gridPreview()?.getAttribute('data-live')).toBe('false')

    // Closing Preview sheet restores hover state.
    const closeBtn = [...document.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === 'Close',
    )!
    await act(async () => closeBtn.click())
    await flushMicrotasks()
    expect(gridPreview()?.getAttribute('data-live')).toBe('true')

    // Open Use theme dialog: ThemeCard preview pauses again.
    const useBtn = [...gridCard.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Use theme',
    )!
    await act(async () => useBtn.click())
    await flushMicrotasks()
    expect(gridPreview()?.getAttribute('data-live')).toBe('false')
  })

  it('shows calm offline empty state on Widgets tab before first sync and warning + Uninstall on pulled My designs items', async () => {
    const myAlert = {
      ...newAlertDesign('Pulled Store Alert'),
      id: 'store-alert-1',
      built_in: false,
      origin: { type: 'import' as const, from: 'store:pulled-pack' },
    }
    const pulledRow: StoreInstalledItem = {
      item_id: 'pulled-pack',
      kind: 'alert',
      format: 'ferrodesign',
      title: 'Pulled Pack',
      version: '1.0.0',
      creator_id: 'maker',
      creator_name: 'Maker',
      installed_at: 1,
      updated_at: 1,
      package_sha256: 'a'.repeat(64),
      design_ids: ['store-alert-1'],
      rule_ids: [],
      plugin_id: null,
      can_undo: false,
      undo_token: null,
      latest_version: null,
      update_available: false,
      pulled_reason: 'Removed due to broken layout',
    }
    let currentDesigns = [BUILTINS.find((d) => d.kind === 'alert')!, myAlert]
    let currentInstalled: StoreInstalledItem[] = [pulledRow]
    const widgetDesign = BUILTINS.find((d) => d.kind === 'widget')!
    let syncedWidgets = false
    const client = {
      designs: vi.fn(async () =>
        syncedWidgets ? [...currentDesigns, widgetDesign] : currentDesigns,
      ),
      activeAlertDesign: vi.fn().mockResolvedValue({ design_id: null }),
      overlays: vi.fn(async () => [] as Overlay[]),
      request: vi.fn(async (method: string, path: string, body?: { id?: string }) => {
        if (method === 'GET' && path === '/api/v1/store/catalog?fresh=true') {
          syncedWidgets = true
          return {
            version: 1,
            generated_at: 0,
            fetched_at: 0,
            stale: false,
            source: 'cloud',
            creators: [],
            items: [],
            installed: currentInstalled,
            last_undo: null,
            warnings: [],
          }
        }
        if (method === 'GET' && path === '/api/v1/store/installed') {
          return { installed: currentInstalled, last_undo: null }
        }
        if (method === 'POST' && path === '/api/v1/store/uninstall' && body?.id === 'pulled-pack') {
          currentDesigns = currentDesigns.filter((d) => d.id !== 'store-alert-1')
          currentInstalled = []
          return {
            action: 'uninstall',
            installed: null,
            designs: [],
            undo: {
              token: 'u',
              action: 'uninstall',
              item_id: 'pulled-pack',
              item_title: 'Pulled Pack',
              created_at: 2,
            },
          }
        }
        return undefined
      }),
    }
    useLive.setState({ conn: { client } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    // Filtering on Alerts then switching to unsynced Widgets still shows offline empty state with Try again.
    await act(async () => {
      root!.render(<Designs tab="alerts" />)
    })
    await flushMicrotasks()
    const alertSearch = host.querySelector<HTMLInputElement>('input[type="search"]')!
    const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setVal.call(alertSearch, 'nonexistent-filter')
      alertSearch.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      root!.render(<Designs tab="widgets" />)
    })
    await flushMicrotasks()
    expect(host.textContent).toContain('No widgets synced yet')
    expect(host.textContent).not.toContain('Nothing matches these filters')

    const tryAgainBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Try again',
    )!
    expect(tryAgainBtn).toBeTruthy()
    await act(async () => tryAgainBtn.click())
    await flushMicrotasks()
    expect(host.textContent).not.toContain('No widgets synced yet')

    await act(async () => {
      setVal.call(alertSearch, '')
      alertSearch.dispatchEvent(new Event('input', { bubbles: true }))
    })

    // Empty pulled_reason on My designs still shows Removed badge + fallback reason.
    currentInstalled = [{ ...pulledRow, pulled_reason: '' }]
    await act(async () => {
      root!.render(<Designs tab="mine" />)
    })
    await flushMicrotasks()
    expect(host.textContent).toContain('Removed from Store: Removed from the Community Store')

    // My designs tab surfaces pulled warning + Uninstall for the pulled Store alert.
    currentInstalled = [pulledRow]
    await act(async () => {
      root!.render(<Designs tab="alerts" />)
    })
    await flushMicrotasks()
    await act(async () => {
      root!.render(<Designs tab="mine" />)
    })
    await flushMicrotasks()
    expect(host.textContent).toContain('Removed')
    expect(host.textContent).toContain('Removed due to broken layout')
    const uninstallBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Uninstall',
    )!
    expect(uninstallBtn).toBeTruthy()
    await act(async () => uninstallBtn.click())
    await flushMicrotasks()
    expect(host.textContent).toContain('No designs of your own yet')

    // Filtering on another tab then switching to empty My designs still shows "No designs of your own yet".
    await act(async () => {
      root!.render(<Designs tab="alerts" />)
    })
    await flushMicrotasks()
    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      set.call(search, 'sparky')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      root!.render(<Designs tab="mine" />)
    })
    await flushMicrotasks()
    expect(host.textContent).toContain('No designs of your own yet')
  })
})
