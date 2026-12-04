// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient, type StoreAsset, type StoreItem } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { BUILTINS } from '@ferrocast/designs'
import { useLive } from '../../lib/store'
import { StoreCardPreview, StoreDetailPreview } from './StorePreviews'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let engine: DemoEngine | null = null
let client: FerroClient

function asset(name: string, role: StoreAsset['role'] = 'preview', mime = 'image/webp') {
  return { name, role, url: `assets/${name}`, sha256: 'x', size: 1, mime } satisfies StoreAsset
}

async function catalogItem(id: string, assets: StoreAsset[]): Promise<StoreItem> {
  const { items } = await client.request<{ items: StoreItem[] }>('GET', '/api/v1/store/catalog')
  return { ...items.find((i) => i.id === id)!, assets }
}

async function render(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root!.render(node))
  return host
}

beforeEach(() => {
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: BUILTINS })
  client = new FerroClient({ base: engine.base, token: DEMO_TOKEN, fetch: engine.fetch })
  // The real engine serves pictures over HTTP; the demo test below sets its own mode.
  useLive.setState({ conn: { client, mode: 'desktop' } as never })
})

afterEach(async () => {
  const r = root
  root = null
  if (r) await act(async () => r.unmount())
  engine?.dispose()
  document.body.innerHTML = ''
  useLive.setState({ conn: null })
})

describe('Store card and detail pictures', () => {
  it('the card shows the first preview picture from the engine asset URL', async () => {
    const item = await catalogItem('aurora-pulse', [
      asset('media-loop.webm', 'media', 'video/webm'),
      asset('landscape-starting_soon.webp'),
      asset('landscape-live.webp'),
    ])
    const host = await render(<StoreCardPreview item={item} />)
    const img = host.querySelector('img')!
    expect(img).not.toBeNull()
    expect(img.getAttribute('src')).toBe(
      client.baseUrl.concat(
        `/api/v1/store/assets/aurora-pulse/landscape-starting_soon.webp?session=${encodeURIComponent(DEMO_TOKEN)}`,
      ),
    )
    expect(img.alt).toBe(item.title)
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(img.getAttribute('decoding')).toBe('async')
    expect(host.querySelectorAll('img')).toHaveLength(1)
  })

  it('demo mode requests no picture: the in-browser engine has no HTTP asset route', async () => {
    const item = await catalogItem('aurora-pulse', [asset('landscape-starting_soon.webp')])
    useLive.setState({ conn: { client, mode: 'demo' } as never })
    const card = await render(<StoreCardPreview item={item} />)
    expect(card.querySelector('img')).toBeNull()
    expect(card.firstElementChild?.className).toContain('aspect-video')
    const detail = await render(<StoreDetailPreview item={item} />)
    expect(detail.querySelector('img')).toBeNull()
    expect(detail.querySelector('[data-testid="store-detail-gallery"]')).toBeNull()
  })

  it('the card falls back to the live preview when there is no preview picture', async () => {
    const item = await catalogItem('aurora-pulse', [asset('clip.webm', 'media', 'video/webm')])
    const host = await render(<StoreCardPreview item={item} />)
    expect(host.querySelector('img')).toBeNull()
    expect(host.firstElementChild?.className).toContain('aspect-video')
    // A picture asset that is not an image is not used either.
    const odd = await catalogItem('aurora-pulse', [asset('a.bin', 'preview', 'application/zip')])
    await act(async () => root!.render(<StoreCardPreview item={odd} />))
    expect(host.querySelector('img')).toBeNull()
  })

  it('the card falls back to the live preview when the picture fails to load', async () => {
    const item = await catalogItem('aurora-pulse', [asset('landscape-starting_soon.webp')])
    const host = await render(<StoreCardPreview item={item} />)
    const img = host.querySelector('img')!
    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })
    expect(host.querySelector('img')).toBeNull()
    expect(host.firstElementChild?.className).toContain('aspect-video')
  })

  it('the detail shows the pictures, steps between them and drops one that fails', async () => {
    const item = await catalogItem('aurora-pulse', [asset('one.webp'), asset('two.webp')])
    const host = await render(<StoreDetailPreview item={item} />)
    const gallery = host.querySelector('[data-testid="store-detail-gallery"]')!
    expect(gallery).not.toBeNull()
    const big = () => gallery.querySelector<HTMLImageElement>('div > img')!
    expect(big().src).toContain('/store/assets/aurora-pulse/one.webp')
    expect(big().alt).toBe(`${item.title}, picture 1 of 2`)
    const next = gallery.querySelector<HTMLButtonElement>('button[aria-label="Next picture"]')!
    await act(async () => next.click())
    expect(big().src).toContain('/two.webp')
    await act(async () => {
      big().dispatchEvent(new Event('error'))
    })
    expect(big().src).toContain('/one.webp')
    expect(gallery.querySelector('button[aria-label="Next picture"]')).toBeNull()
  })

  it('the detail keeps the live preview when there is no picture', async () => {
    const item = await catalogItem('aurora-pulse', [])
    const host = await render(<StoreDetailPreview item={item} />)
    expect(host.querySelector('[data-testid="store-detail-gallery"]')).toBeNull()
    expect(host.querySelector('img')).toBeNull()
  })

  it('the detail keeps the chosen picture when an earlier, unchosen thumbnail fails', async () => {
    const item = await catalogItem('aurora-pulse', [
      asset('a.webp'),
      asset('b.webp'),
      asset('c.webp'),
      asset('d.webp'),
    ])
    const host = await render(<StoreDetailPreview item={item} />)
    const gallery = host.querySelector('[data-testid="store-detail-gallery"]')!
    const big = () => gallery.querySelector<HTMLImageElement>('div > img')!
    await act(async () => {
      gallery.querySelector<HTMLButtonElement>('button[aria-label="Show picture 3 of 4"]')!.click()
    })
    expect(big().src).toContain('/c.webp')
    const thumbB = gallery.querySelector<HTMLImageElement>(
      'button[aria-label="Show picture 2 of 4"] img',
    )!
    await act(async () => {
      thumbB.dispatchEvent(new Event('error'))
    })
    expect(big().src).toContain('/c.webp')
  })
})
