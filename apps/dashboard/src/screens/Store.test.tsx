// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BUILTINS } from '@ferrocast/designs'
import { FerroClient } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import type { Route } from '../lib/router'
import { Store } from './Store'

// The real scene is drawn only for the one card the pointer is on (and a page's viewer).
vi.mock('../components/design/previews', () => ({
  ScenePreview: ({ design, live }: { design: { id: string }; live?: boolean }) => (
    <div data-testid={`scene-preview-${design.id}`} data-live={String(!!live)} />
  ),
  WidgetPreview: () => <div />,
  useSampleState: () => ({ events: [], chat: [], links: null, labels: null }),
}))
vi.mock('../components/design/DesignStage', () => ({ DesignStage: () => <div /> }))
vi.mock('../components/design/theme-obs', () => ({
  MakeItYoursDialog: ({ design, onClose }: { design: { name: string }; onClose: () => void }) => (
    <div role="dialog" aria-label={`Make ${design.name} yours`}>
      <button onClick={onClose}>Close styling</button>
    </div>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type StoreRouteProp = Extract<Route, { name: 'store' }>
let root: Root | null = null
let engine: DemoEngine
let host: HTMLElement

async function flush(turns = 10) {
  await act(async () => {
    for (let i = 0; i < turns; i++) {
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    }
  })
}
async function flushUntil(fn: () => boolean, max = 80) {
  for (let i = 0; i < max; i++) {
    if (fn()) return
    await flush(1)
  }
  throw new Error('Condition did not become true after flushing async turns')
}

async function mount(
  route: StoreRouteProp = { name: 'store' },
  opts: {
    fault?: Parameters<DemoEngine['setStoreFault']>[0]
    engine?: DemoEngine
    onClient?: (c: FerroClient) => void
  } = {},
) {
  engine = opts.engine ?? new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
  if (opts.fault) engine.setStoreFault(opts.fault)
  const client = new FerroClient({
    base: engine.base,
    token: DEMO_TOKEN,
    fetch: engine.fetch,
    sleep: async () => {},
  })
  opts.onClient?.(client)
  useLive.setState({ conn: { client, mode: 'demo' } as never })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await render(route)
  return client
}
async function render(route: StoreRouteProp) {
  await act(async () => {
    root!.render(
      <>
        <Store route={route} />
        <Toaster />
      </>,
    )
  })
  await flushUntil(
    () =>
      !!host.querySelector(
        '[data-testid="store-item-detail"], [data-testid="store-creator-page"]',
      ) ||
      host.querySelectorAll('article').length > 0 ||
      !!host.querySelector('[role="alert"]'),
  )
  await flush(3)
}

beforeEach(() => {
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
  })) as never
  ;(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

afterEach(async () => {
  const r = root
  root = null
  if (r) await act(async () => r.unmount())
  engine?.dispose()
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
  vi.restoreAllMocks()
})

const card = (slug: string) =>
  host.querySelector<HTMLElement>(`[data-testid="store-card-${slug}"]`) as HTMLElement
const btn = (el: ParentNode, text: string | RegExp) =>
  [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent ?? ''),
  )
const click = async (n: Element | undefined | null) => {
  expect(n).toBeTruthy()
  await act(async () => (n as HTMLElement).click())
  await flush(6)
}
const screen = () => host.querySelector('[data-testid="store-screen"]') as HTMLElement
const names = () => [...host.querySelectorAll('article h3')].map((h) => h.textContent ?? '')

describe('All designs', () => {
  it('lists the Store packs and the built-in designs in two sections, and no sidebar', async () => {
    await mount()
    const headings = [...host.querySelectorAll('h2')].map((h) => h.textContent)
    expect(headings).toContain('In the Store')
    expect(headings).toContain('Built in')
    expect(card('aurora-pulse')).toBeTruthy()
    expect(host.querySelector('aside[aria-label="Filters"]')).toBeNull()
    // The names: Store pack, built-in.
    expect(names()).toContain('Aurora Pulse')
    expect(names().length).toBeGreaterThan(10)
  })

  it('every card has a picture area and names a link to its own page, not a popup', async () => {
    await mount()
    const c = card('aurora-pulse')
    const link = c.querySelector<HTMLAnchorElement>('h3 a')!
    expect(link.getAttribute('href')).toBe('#/store/aurora-pulse')
    expect(document.querySelector('dialog[open]')).toBeNull()
    for (const a of host.querySelectorAll('article')) {
      expect(a.querySelector('h3 a')?.getAttribute('href')).toMatch(/^#\/store\/[^/]+$/)
      // Never an empty dark box: a picture, a still design, or a colour fallback, in the thumb.
      const thumb = a.querySelector('[data-testid="card-thumb"]')
      expect(thumb).toBeTruthy()
      expect(thumb!.children.length).toBeGreaterThan(0)
    }
  })

  it('a pack with a picture shows it before install; a broken one falls back, no broken icon', async () => {
    await mount()
    const ok = card('aurora-pulse').querySelector('[data-testid="card-thumb"] img')
    expect(ok?.getAttribute('src')).toMatch(/^data:image\//)
    // The fixture whose picture will not load: the picture is there first, then fails, then the
    // thumb shows a swatch instead.
    const thumb = card('molten-studio-frame').querySelector('[data-testid="card-thumb"]')!
    const img = thumb.querySelector('img')
    expect(img).toBeTruthy()
    await act(async () => void img!.dispatchEvent(new Event('error')))
    expect(thumb.querySelector('img')).toBeNull()
    expect(thumb.getAttribute('data-thumb')).not.toBe('picture')
    expect(thumb.children.length).toBeGreaterThan(0)
  })

  it('a chip and the search narrow the grid; Clear filters brings it back', async () => {
    await mount()
    const all = names().length
    await click(btn(host, /^Alerts/))
    expect(names().length).toBeLessThan(all)
    expect(names()).toContain('Arcade Ticker Alert')
    expect(btn(host, /^Alerts/)?.getAttribute('aria-pressed')).toBe('true')
    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      set.call(search, 'zzz-nothing')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).toContain('Nothing matches that')
    await click(btn(host, 'Clear filters'))
    expect(names().length).toBe(all)
  })

  it('opens on the chip the address names, and on Vertical only', async () => {
    await mount({ name: 'store', kind: 'theme', orientation: 'vertical' })
    expect(btn(host, /^Themes/)?.getAttribute('aria-pressed')).toBe('true')
    expect(names()).toEqual(['Pocket Portrait'])
    expect(host.textContent).toContain('Vertical only')
  })

  it('Get installs a pack: the card says Installed with Use; the undo bar takes it back', async () => {
    await mount()
    await click(btn(card('tracer-grid'), 'Get'))
    const after = card('tracer-grid')
    expect(after.textContent).toContain('Installed')
    expect(btn(after, 'Use')).toBeTruthy()
    expect(host.querySelector('[data-testid="store-undo-bar"]')?.textContent).toContain(
      'Tracer Grid',
    )
    // One card for the installed copy, not two.
    expect(names().filter((n) => n === 'Tracer Grid')).toHaveLength(1)
    await click(btn(host.querySelector('[data-testid="store-undo-bar"]')!, /Undo/))
    // Nothing else of the pack was touched, so Undo is direct.
    await flushUntil(() => !!btn(card('tracer-grid'), 'Get'))
    expect(card('tracer-grid').textContent).not.toContain('Installed')
  })

  it('a pack with an update shows Update and updates', async () => {
    const first = new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
    const post = await first.fetch('/api/v1/store/install', {
      method: 'POST',
      headers: { authorization: `Bearer ${DEMO_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'tracer-grid' }),
    })
    expect(post.ok).toBe(true)
    first.bumpStoreItemVersion('tracer-grid', '1.1.0')
    await mount({ name: 'store' }, { engine: first })
    expect(card('tracer-grid').textContent).toContain('Update ready')
    await click(btn(card('tracer-grid'), 'Update'))
    await flushUntil(() => !card('tracer-grid').textContent?.includes('Update ready'))
    expect(btn(card('tracer-grid'), 'Use')).toBeTruthy()
  })

  it('a refused install says why and leaves the card as it was', async () => {
    await mount()
    engine.setStoreFault('tampered_asset')
    await click(btn(card('tracer-grid'), 'Get'))
    expect(document.body.textContent).toContain('fingerprint')
    expect(btn(card('tracer-grid'), 'Get')?.disabled).toBe(false)
  })

  it('offline: the built-ins stay, the error offers Try again, and it recovers', async () => {
    await mount({ name: 'store' }, { fault: 'unreachable' })
    expect(screen().querySelector('[role="alert"]')).toBeTruthy()
    expect(names().length).toBeGreaterThan(5)
    expect(card('aurora-pulse')).toBeFalsy()
    engine.setStoreFault(null)
    await click(btn(host, /Try again|Retry/))
    await flushUntil(() => !!card('aurora-pulse'))
  })

  it('an empty catalog says so calmly and keeps the built-ins', async () => {
    await mount({ name: 'store' }, { fault: 'empty' })
    expect(host.querySelector('[data-testid="store-not-published"]')).toBeTruthy()
    expect(screen().querySelector('[role="alert"]')).toBeNull()
    expect(names().length).toBeGreaterThan(5)
  })
})

describe('My designs', () => {
  it('has a Make new design button and a "+" card first, Import, and Edit on each design', async () => {
    await mount({ name: 'store', view: 'mine' })
    expect(btn(host, 'Make new design')).toBeTruthy()
    expect(btn(host, 'Import')).toBeTruthy()
    const first = host.querySelector('ul[aria-label="My designs"] > li')!
    expect(first.querySelector('[data-testid="make-new-card"]')).toBeTruthy()
    expect(host.textContent).toContain('No designs of your own yet')
  })

  it('a design you made shows with Edit, and the search finds it', async () => {
    const client = await mount({ name: 'store', view: 'mine' })
    const d = (await client.designs()).find((x) => x.built_in)!
    const copy = await client.duplicateDesign(d.id)
    await act(async () => root!.unmount())
    host.remove()
    root = null
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await render({ name: 'store', view: 'mine' })
    await flushUntil(() => host.querySelectorAll('ul[aria-label="My designs"] article').length > 0)
    const mine = host.querySelector('ul[aria-label="My designs"] article')!
    const edit = [...mine.querySelectorAll('a')].find((a) => /^Edit/.test(a.textContent ?? ''))!
    expect(edit.getAttribute('href')).toBe(`#/designer/${encodeURIComponent(copy.id)}`)
    expect(mine.querySelector('h3 a')?.getAttribute('href')).toBe(
      `#/store/${encodeURIComponent(copy.id)}`,
    )
  })

  it('the tabs are links with counts and the current one is marked', async () => {
    await mount({ name: 'store', view: 'mine' })
    const nav = host.querySelector('nav[aria-label="Store views"]')!
    const links = [...nav.querySelectorAll('a')]
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#/store', '#/store/mine'])
    expect(links[1]!.getAttribute('aria-current')).toBe('page')
    expect(links[0]!.getAttribute('aria-current')).toBeNull()
  })
})

describe('an item page', () => {
  it('shows the picture area, About, and ONE row of actions for a pack to install', async () => {
    await mount({ name: 'store', item: 'aurora-pulse' })
    const page = host.querySelector('[data-testid="store-item-detail"]')!
    expect(page.querySelector('h1')?.textContent).toBe('Aurora Pulse')
    expect(page.textContent).toContain('About')
    const row = page.querySelector('[data-testid="item-actions"]')!
    expect([...row.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
      'Install',
    ])
    expect(page.querySelector('a[href="#/store"]')?.textContent).toContain('Back to Store')
    // It is a page: nothing opened as a dialog.
    expect(document.querySelector('dialog[open]')).toBeNull()
  })

  it('an installed pack gets Uninstall, Make it yours, Duplicate & customise, Use theme in the one row', async () => {
    await mount({ name: 'store', item: 'aurora-pulse' })
    await click(btn(host, 'Install'))
    await flushUntil(() => !!btn(host, 'Uninstall'))
    const row = host.querySelector('[data-testid="item-actions"]')!
    const labels = [...row.querySelectorAll('button, a')].map((b) => b.textContent?.trim())
    expect(labels).toEqual(['Uninstall', 'Make it yours', 'Duplicate & customise', 'Use theme'])
    // Make it yours opens its dialog from the page.
    await click(btn(row, 'Make it yours'))
    expect(document.querySelector('[aria-label^="Make "]')).toBeTruthy()
  })

  it('a built-in design: Make it yours / Duplicate & customise / Use theme, scene tabs', async () => {
    const theme = BUILTINS.find((d) => d.kind === 'theme' && d.content.scenes.length > 1)!
    await mount({ name: 'store', item: theme.id })
    const row = host.querySelector('[data-testid="item-actions"]')!
    expect([...row.querySelectorAll('button')].map((b) => b.textContent?.trim())).toEqual([
      'Make it yours',
      'Duplicate & customise',
      'Use theme',
    ])
    const tabs = [...host.querySelectorAll('[role="tab"]')]
    expect(tabs.length).toBeGreaterThan(1)
    await click(tabs[1])
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true')
    expect(btn(host, 'Use just this screen')).toBeTruthy()
  })

  it('an item that is not in the Store says so with a way back', async () => {
    await mount({ name: 'store', item: 'no-such-thing' })
    await flushUntil(() => host.textContent?.includes('isn’t in the Store') ?? false)
    expect(host.querySelector('a[href="#/store"]')?.textContent).toContain('Back to the Store')
  })

  it('a designs list that fails to load shows its error, not a skeleton for good', async () => {
    await mount(
      { name: 'store', item: 'builtin.forge' },
      { onClient: (c) => void vi.spyOn(c, 'designs').mockRejectedValue(new Error('boom')) },
    )
    await flushUntil(() => !!screen().querySelector('[role="alert"]'))
    expect(host.querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('a creator page lists their packs as cards', async () => {
    await mount({ name: 'store', creator: 'mira-atelier' })
    await flushUntil(() => !!host.querySelector('[data-testid="store-creator-page"]'))
    expect(host.querySelector('[data-testid="store-creator-page"]')?.textContent).toContain(
      'Aurora Pulse',
    )
  })
})
