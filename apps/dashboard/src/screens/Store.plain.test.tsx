// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { BUILTINS } from '@ferrocast/designs'
import { Toaster } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import { Store } from './Store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let engine: DemoEngine | null = null

async function flushUntil(fn: () => boolean, maxTurns = 80): Promise<void> {
  for (let i = 0; i < maxTurns; i++) {
    if (fn()) return
    await act(async () => {
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
  }
  throw new Error('Condition did not become true after flushing async turns')
}

beforeEach(() => {
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open')
  }
})

afterEach(async () => {
  const r = root
  root = null
  if (r) await act(async () => r.unmount())
  engine?.dispose()
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
})

const FORBIDDEN = [
  /Fingerprint/,
  /ferrocast:\/\/store\/install\//,
  /local mount/,
  /Re-measure/,
  /\bnodes\b/,
  /\d+\/100/,
]
// Light and balanced packs show no card perf badge at all; only heavy packs show the "Heavy" exception.
// The pack window still says it as one plain line.
const DETAIL_PERF_LINES = [
  'Light. Safe while gaming.',
  'Runs smoothly on most PCs.',
  'Needs a strong PC.',
]

async function mount(route: React.ComponentProps<typeof Store>['route']) {
  engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
  const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
  useLive.setState({ conn: { client, mode: 'demo' } as never })
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => {
    root!.render(
      <>
        <Store route={route} />
        <Toaster />
      </>,
    )
  })
  return { host, client }
}

describe('Store: plain words in the detail view', () => {
  it('shows one plain performance badge and none of the technical lines', async () => {
    await mount({ name: 'store', item: 'aurora-pulse' })
    await flushUntil(() => !!document.querySelector('dialog[open]'))
    const dlg = document.querySelector('dialog[open]')!
    const text = dlg.textContent ?? ''
    for (const bad of FORBIDDEN) expect(text, String(bad)).not.toMatch(bad)
    expect(text).toContain('Runs smooth on this PC')
    const lines = DETAIL_PERF_LINES.filter((w) => text.includes(w))
    expect(lines, 'exactly one performance line').toHaveLength(1)
    // The pack can still be installed from here, and its link can still be copied.
    const names = [...dlg.querySelectorAll('button')].map(
      (b) => b.getAttribute('aria-label') ?? b.textContent?.trim() ?? '',
    )
    expect(names).toContain('Install')
    expect(names).toContain('Copy link')
  })

  it('Copy link says "Link copied" only after the clipboard accepted it, and says so when it refuses', async () => {
    const write = vi.fn(async (_: string) => {})
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: write },
      configurable: true,
    })
    await mount({ name: 'store', item: 'aurora-pulse' })
    await flushUntil(() => !!document.querySelector('dialog[open]'))
    const copy = () =>
      document.querySelector<HTMLButtonElement>('dialog[open] button[aria-label="Copy link"]')!
    await act(async () => copy().click())
    await flushUntil(() => (document.body.textContent ?? '').includes('Link copied'))
    expect(write).toHaveBeenCalledWith('ferrocast://store/install/aurora-pulse')
    expect(document.body.textContent).not.toContain('store/install')

    // A refused write (no permission): no success notice, a plain error with what to do.
    const copied = () => (document.body.textContent ?? '').split('Link copied').length - 1
    expect(copied()).toBe(1)
    write.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'))
    await act(async () => copy().click())
    await flushUntil(() => (document.body.textContent ?? '').includes('Couldn’t copy'))
    expect(copied(), 'no second success notice').toBe(1)
  })

  it('the Saved list says "No saved packs yet" only when nothing is saved, not when a filter hides a saved pack', async () => {
    localStorage.setItem('fc.store.saved', JSON.stringify(['aurora-pulse']))
    const { host } = await mount({ name: 'store' })
    await flushUntil(() => !!host.querySelector('[data-testid="store-card-aurora-pulse"]'))
    const click = async (label: RegExp) =>
      act(async () => {
        ;[...host.querySelectorAll<HTMLButtonElement>('[aria-label="Store categories"] button')]
          .find((b) => label.test(b.textContent ?? ''))!
          .click()
      })
    await click(/^Saved/)
    expect(host.querySelector('[data-testid="store-card-aurora-pulse"]')).not.toBeNull()
    // Hide its trust group: the pack is still saved, so the page must not claim otherwise.
    const pure = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find((i) =>
      /Pure data/.test(i.parentElement?.textContent ?? ''),
    )!
    const sandbox = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find(
      (i) => /Sandboxed/.test(i.parentElement?.textContent ?? ''),
    )!
    await act(async () => pure.click())
    await act(async () => sandbox.click())
    expect(host.textContent).not.toContain('No saved packs yet')
    expect(host.textContent).toContain('No store items match that search')
    // Nothing saved at all: the plain message.
    localStorage.clear()
  })

  it('omits "Runs smoothly" and "Very light" on cards, shows only "Heavy" exception, and cuts overflowing tags cleanly with "+2"', async () => {
    const heavyDesign = {
      id: 'heavy-pack',
      kind: 'theme' as const,
      name: 'Heavy Pack',
      content: {
        scenes: [
          {
            key: 'main',
            name: 'Main',
            width: 1920,
            height: 1080,
            layers: [
              ...Array.from({ length: 12 }, (_, idx) => ({
                id: `vid-${idx}`,
                kind: 'layer',
                x: 0,
                y: 0,
                w: 320,
                h: 180,
                config: { type: 'video', src: `clip-${idx}.mp4`, filter: 'blur(8px)' },
              })),
            ],
          },
        ],
      },
    }
    const { host } = await (async () => {
      engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
      const realFetch = engine.fetch
      const wrappedFetch: typeof fetch = async (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        const res = await realFetch(url, init)
        if (url.endsWith('/api/v1/store/catalog')) {
          const data = (await res.json()) as {
            items: Array<Record<string, unknown>>
            creators: unknown[]
          }
          const basePlugin = data.items.find((i) => i.id === 'soft-dimmer-shader')!
          data.items.push({
            ...basePlugin,
            id: 'heavy-shader-pack',
            title: 'Heavy Shader Pack',
            preview: {
              palette: ['#101216', '#ffa424', '#33d4ff'],
              style: 'bold',
              motion: 'lively',
              headline: 'Heavy',
              subline: 'Heavy shaders',
              layers_hint: 12,
              design: heavyDesign,
            },
          })
          return new Response(JSON.stringify(data), {
            status: res.status,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return res
      }
      const rectSpy = vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockImplementation(function (this: HTMLElement) {
          if (this.dataset.testid === 'store-tags-row') {
            return {
              width: 170,
              height: 24,
              top: 0,
              left: 0,
              right: 170,
              bottom: 24,
              x: 0,
              y: 0,
              toJSON: () => ({}),
            } as DOMRect
          }
          if (this.dataset.measureTag !== undefined) {
            return {
              width: 105,
              height: 22,
              top: 0,
              left: 0,
              right: 105,
              bottom: 22,
              x: 0,
              y: 0,
              toJSON: () => ({}),
            } as DOMRect
          }
          if (this.dataset.measureOverflow !== undefined) {
            return {
              width: 34,
              height: 22,
              top: 0,
              left: 0,
              right: 34,
              bottom: 22,
              x: 0,
              y: 0,
              toJSON: () => ({}),
            } as DOMRect
          }
          return {
            width: 0,
            height: 0,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            x: 0,
            y: 0,
            toJSON: () => ({}),
          } as DOMRect
        })
      const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: wrappedFetch })
      useLive.setState({ conn: { client, mode: 'demo' } as never })
      const el = document.body.appendChild(document.createElement('div'))
      root = createRoot(el)
      await act(async () => {
        root!.render(
          <>
            <Store route={{ name: 'store' }} />
            <Toaster />
          </>,
        )
      })
      await flushUntil(() => !!el.querySelector('[data-testid="store-card-heavy-shader-pack"]'))
      rectSpy.mockRestore()
      return { host: el }
    })()

    const aurora = host.querySelector<HTMLElement>('[data-testid="store-card-aurora-pulse"]')!
    expect(aurora.textContent).not.toMatch(/\d+\/100/)
    expect(aurora.textContent).not.toContain('Runs smoothly')
    expect(aurora.textContent).not.toContain('Very light')
    expect(aurora.className).toContain('h-full')

    const heavy = host.querySelector<HTMLElement>('[data-testid="store-card-heavy-shader-pack"]')!
    const tagRow = heavy.querySelector<HTMLElement>('[data-testid="store-tags-row"]')!
    expect(tagRow.className).toContain('flex-nowrap')
    const more = tagRow.querySelector<HTMLElement>('[data-testid="store-tags-more"]')!
    expect(more).not.toBeNull()
    expect(more.tagName).not.toBe('BUTTON')
    expect(more.textContent).toBe('+2')
    expect(more.getAttribute('aria-label')).toContain('Heavy')
    expect(more.getAttribute('aria-label')).toContain('Plugin / Shader')
    expect(more.getAttribute('aria-label')).toContain('Shader (sandboxed)')
  })
})

describe('Store: featured packs come first', () => {
  it('lists featured items before the rest, keeping the catalog order inside each group', async () => {
    const { host, client } = await mount({ name: 'store' })
    const { items } = await client.request<{ items: { id: string; featured: boolean }[] }>(
      'GET',
      '/api/v1/store/catalog',
    )
    const raw = items.map((i) => i.id)
    const want = [...items.filter((i) => i.featured), ...items.filter((i) => !i.featured)].map(
      (i) => i.id,
    )
    // The test is only worth something when the catalog itself is not already in that order.
    expect(want).not.toEqual(raw)
    await flushUntil(() => !!host.querySelector('[data-testid^="store-card-"]'))
    const shown = [...host.querySelectorAll('[data-testid^="store-card-"]')].map((e) =>
      e.getAttribute('data-testid')!.replace('store-card-', ''),
    )
    expect(shown).toEqual(want.filter((id) => shown.includes(id)))
  })
})

describe('Store: 4.2 cloud catalog, core deduping, offline/cached notices, and pulled packs', () => {
  async function renderStore(route: React.ComponentProps<typeof Store>['route']) {
    if (root) {
      const prev = root
      root = null
      await act(async () => prev.unmount())
    }
    const client = new FerroClient({ base: engine!.base, token: DEMO_TOKEN, fetch: engine!.fetch })
    useLive.setState({ conn: { client, mode: 'demo' } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <Store route={route} />
          <Toaster />
        </>,
      )
    })
    return host
  }

  it('excludes core: true items from Store grid and category counts, and keeps slim hints working', async () => {
    const { host } = await mount({ name: 'store' })
    await flushUntil(() => !!host.querySelector('[data-testid="store-card-aurora-pulse"]'))
    const builtinForge = BUILTINS.find((d) => d.id === 'builtin.forge')!
    engine!.addCoreStoreItem(builtinForge)
    engine!.setStorePreviewHints('aurora-pulse', {
      scenes_hint: 5,
      has_alerts: true,
      omitDesign: true,
    })

    const refreshBtn = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Refresh catalog"]',
    )!
    await act(async () => refreshBtn.click())
    await flushUntil(() => host.querySelectorAll('[data-testid^="store-card-"]').length > 0)

    expect(host.querySelector(`[data-testid="store-card-${builtinForge.id}"]`)).toBeNull()
    expect(
      [...host.querySelectorAll('[data-testid^="store-card-"] button')].some(
        (b) => b.textContent?.trim() === builtinForge.name,
      ),
    ).toBe(false)
    expect(host.querySelector('[aria-label="Store categories"] button')?.textContent).toContain(
      '11',
    )

    // Detail view still renders "What you get" from scenes_hint and has_alerts without preview.design.
    await renderStore({ name: 'store', item: 'aurora-pulse' })
    await flushUntil(() => !!document.querySelector('dialog[open]'))
    const dlg = document.querySelector('dialog[open]')!
    expect(dlg.textContent).toContain('5 scenes')
    expect(dlg.textContent).toContain('Alerts')
  })

  it('shows cached notice while keeping cached items, and handles bundled offline vs 404 cleanly', async () => {
    const { host } = await mount({ name: 'store' })
    await flushUntil(() => !!host.querySelector('[data-testid="store-card-aurora-pulse"]'))

    // Cache fallback on fresh=false keeps items visible with a quiet cached notice.
    engine!.setStoreSource('cache', { code: 'store_unreachable', message: 'Offline.' })
    const cachedHost = await renderStore({ name: 'store' })
    await flushUntil(() => !!cachedHost.querySelector('[data-testid="store-cached-banner"]'))
    expect(cachedHost.querySelector('[data-testid="store-card-aurora-pulse"]')).not.toBeNull()
    expect(cachedHost.textContent).toContain('showing your saved catalog')

    // Explicit Try again (fresh=true) fails cleanly while keeping cached cards visible.
    const tryAgain = [...cachedHost.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Try again',
    )!
    await act(async () => tryAgain.click())
    await flushUntil(() => !!cachedHost.querySelector('[role="alert"]'))
    expect(cachedHost.querySelector('[data-testid="store-card-aurora-pulse"]')).not.toBeNull()

    // Day-0 bundled offline shows store-offline-banner without bogus "No store items match that search".
    engine!.setStoreSource('bundled', { code: 'store_unreachable', message: 'Offline.' })
    const bundledHost = await renderStore({ name: 'store' })
    await flushUntil(() => !!bundledHost.querySelector('[data-testid="store-offline-banner"]'))
    expect(bundledHost.textContent).not.toContain('No store items match that search')

    // Day-0 bundled 404 shows store-not-published without bogus filter empty state.
    engine!.setStoreSource('bundled', {
      code: 'store_unreachable',
      message: 'The catalog server didn’t answer: it said 404 Not Found',
    })
    const notPubHost = await renderStore({ name: 'store' })
    await flushUntil(() => !!notPubHost.querySelector('[data-testid="store-not-published"]'))
    expect(notPubHost.textContent).not.toContain('No store items match that search')
  })

  it('shows warning + Uninstall on pulled installed items and omits false Undo hint', async () => {
    const { host } = await mount({ name: 'store' })
    await flushUntil(() => !!host.querySelector('[data-testid="store-card-aurora-pulse"]'))
    const installBtn = [
      ...host.querySelectorAll<HTMLButtonElement>('[data-testid="store-card-aurora-pulse"] button'),
    ].find((b) => b.textContent?.trim() === 'Install')!
    await act(async () => installBtn.click())
    await flushUntil(() => !!host.querySelector('[data-testid="installed-row-aurora-pulse"]'))

    engine!.pullStoreItem('aurora-pulse', 'Removed due to a shader bug')
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-label="Refresh catalog"]')!.click()
    })
    await flushUntil(() => !!host.querySelector('[data-testid="store-pulled-banner"]'))

    const banner = host.querySelector('[data-testid="store-pulled-banner"]')!
    expect(banner.textContent).toContain('Aurora Pulse')
    expect(banner.textContent).toContain('Removed due to a shader bug')

    const row = host.querySelector('[data-testid="installed-row-aurora-pulse"]')!
    expect(row.textContent).toContain('Removed from Store')
    expect(row.textContent).toContain('Removed due to a shader bug')

    const uninstallBtn = [...row.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Uninstall',
    )!
    await act(async () => uninstallBtn.click())
    await flushUntil(() => !host.querySelector('[data-testid="installed-row-aurora-pulse"]'))
    expect(host.querySelector('[data-testid="store-pulled-banner"]')).toBeNull()
    expect(document.body.textContent).toContain('Uninstalled removed Store package.')
    expect(document.body.textContent).not.toContain('Click Undo to restore')
  })

  it('normalizes empty pulled_reason without broken punctuation and opens core item links in Designs', async () => {
    const { host } = await mount({ name: 'store' })
    await flushUntil(() => !!host.querySelector('[data-testid="store-card-aurora-pulse"]'))

    // Empty pulled_reason falls back cleanly in banner and installed row.
    const installBtn = [
      ...host.querySelectorAll<HTMLButtonElement>('[data-testid="store-card-aurora-pulse"] button'),
    ].find((b) => b.textContent?.trim() === 'Install')!
    await act(async () => installBtn.click())
    await flushUntil(() => !!host.querySelector('[data-testid="installed-row-aurora-pulse"]'))

    engine!.pullStoreItem('aurora-pulse', '')
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-label="Refresh catalog"]')!.click()
    })
    await flushUntil(() => !!host.querySelector('[data-testid="store-pulled-banner"]'))

    const banner = host.querySelector('[data-testid="store-pulled-banner"]')!
    expect(banner.textContent).toContain('Aurora Pulse — Removed from the Community Store')
    const row = host.querySelector('[data-testid="installed-row-aurora-pulse"]')!
    expect(row.textContent).toContain('Removed from Store: Removed from the Community Store.')

    // Core item view link offers "Open in Designs" and navigates to #/designs instead of broken store item route.
    const builtinForge = BUILTINS.find((d) => d.id === 'builtin.forge')!
    engine!.addCoreStoreItem(builtinForge)
    window.location.hash = '#/store'
    const openLinkBtn = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Open ferrocast:// link'),
    )!
    await act(async () => openLinkBtn.click())
    await flushUntil(() => !!document.querySelector('[data-testid="ferrocast-link-dialog"]'))
    const dlg = document.querySelector('[data-testid="ferrocast-link-dialog"]')!
    const input = dlg.querySelector<HTMLInputElement>('input')!
    const inspectBtn = [...dlg.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Inspect',
    )!
    expect(input.value).toBe('')
    expect(inspectBtn.disabled).toBe(true)
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      set.call(input, 'ferrocast://store/item/builtin.forge')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(inspectBtn.disabled).toBe(false)
    await act(async () => inspectBtn.click())
    await flushUntil(() => dlg.textContent?.includes('Open in Designs') ?? false)
    const openInDesignsBtn = [...dlg.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Open in Designs',
    )!
    await act(async () => openInDesignsBtn.click())
    expect(window.location.hash).toBe('#/designs')
  })
})
