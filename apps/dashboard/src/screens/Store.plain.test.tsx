// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
const PERF_WORDS = ['Very light', 'Runs smoothly', 'Needs a strong PC']
// The pack window says it as one plain line.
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

  it('the cards show the same plain badge instead of a score', async () => {
    const { host } = await mount({ name: 'store' })
    await flushUntil(() => !!host.querySelector('[data-testid="store-card-aurora-pulse"]'))
    const card = host.querySelector<HTMLElement>('[data-testid="store-card-aurora-pulse"]')!
    expect(card.textContent).not.toMatch(/\d+\/100/)
    expect(PERF_WORDS.some((w) => card.textContent?.includes(w))).toBe(true)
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
