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

describe('Store: an item for a newer Ferrocast', () => {
  it('stays listed with "Needs Ferrocast X or later" and no Install, on the card and in its detail', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
    engine.setStoreItemMinApp('aurora-pulse', '99.0.0')
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    useLive.setState({ conn: { client, mode: 'demo' } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <Store route={{ name: 'store' }} />
          <Toaster />
        </>,
      )
    })
    await flushUntil(() => !!host.querySelector('[data-testid="store-card-aurora-pulse"]'))
    const card = host.querySelector<HTMLElement>('[data-testid="store-card-aurora-pulse"]')!
    // The card says why in words, and its one button is switched off.
    expect(card.textContent).toContain('Needs Ferrocast 99.0.0 or later')
    const btn = card.querySelector<HTMLButtonElement>('button')!
    expect(btn.disabled).toBe(true)
    // An item this Ferrocast can use still installs.
    const other = host.querySelector<HTMLElement>('[data-testid="store-card-intermission-slate"]')!
    expect(other.querySelector<HTMLButtonElement>('button')?.disabled).toBe(false)
    expect(other.textContent).toContain('Get')
    // Its own page: the same note as the main button, no Install.
    await act(async () => {
      root!.render(
        <>
          <Store route={{ name: 'store', item: 'aurora-pulse' }} />
          <Toaster />
        </>,
      )
    })
    await flushUntil(() => !!host.querySelector('[data-testid="store-item-detail"]'))
    const names = () => [
      ...host.querySelectorAll<HTMLButtonElement>('[data-testid="item-actions"] button'),
    ]
    expect(
      names().find((b) => b.textContent?.trim() === 'Needs Ferrocast 99.0.0 or later')?.disabled,
    ).toBe(true)
    // The disabled note is the one and only action: no Install, no Get.
    expect(names().map((b) => b.textContent?.trim())).toEqual(['Needs Ferrocast 99.0.0 or later'])
  })

  it('an installed item whose update needs a newer Ferrocast can still be uninstalled', async () => {
    engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
    const client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
    await client.request('POST', '/api/v1/store/install', { id: 'aurora-pulse' })
    engine.bumpStoreItemVersion('aurora-pulse', '9.9.0')
    engine.setStoreItemMinApp('aurora-pulse', '99.0.0')
    useLive.setState({ conn: { client, mode: 'demo' } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <>
          <Store route={{ name: 'store', item: 'aurora-pulse' }} />
          <Toaster />
        </>,
      )
    })
    await flushUntil(() => !!host.querySelector('[data-testid="store-item-detail"]'))
    const names = () =>
      [...host.querySelectorAll('[data-testid="item-actions"] button')].map((b) =>
        b.textContent?.trim(),
      )
    await flushUntil(() => names().includes('Uninstall'))
    expect(names().join('|')).toContain('Needs Ferrocast 99.0.0 or later')
    expect(names().some((n) => /^Update to/.test(n ?? ''))).toBe(false)
  })
})
