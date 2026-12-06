import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BUILTINS } from '@ferrocast/designs'
import type { Overlay, ThemeDesign } from '@ferrocast/api'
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
})
