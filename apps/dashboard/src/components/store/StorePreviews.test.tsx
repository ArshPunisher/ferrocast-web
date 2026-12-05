// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FerroClient, type StoreAsset, type StoreItem } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { BUILTINS } from '@ferrocast/designs'
import { useLive } from '../../lib/store'
import { CardThumb, StoreDetailPreview } from './StorePreviews'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
const extraRoots: Root[] = []
let engine: DemoEngine | null = null
let client: FerroClient

function asset(name: string, role: StoreAsset['role'] = 'preview', mime = 'image/webp') {
  return { name, role, url: `assets/${name}`, sha256: 'x', size: 1, mime } satisfies StoreAsset
}

async function catalogItem(id: string, assets: StoreAsset[]): Promise<StoreItem> {
  const { items } = await client.request<{ items: StoreItem[] }>('GET', '/api/v1/store/catalog')
  return { ...items.find((i) => i.id === id)!, assets }
}

/** The card picture of a Store pack the way the grid draws it. */
function Thumb({ item, playing }: { item: StoreItem; playing?: boolean }) {
  return <CardThumb item={item} design={item.preview.design ?? null} playing={playing ?? false} />
}

async function render(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.body.appendChild(document.createElement('div'))
  // A test may render twice: every root is kept so afterEach unmounts each of them.
  if (root) extraRoots.push(root)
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
  for (const e of extraRoots.splice(0)) await act(async () => e.unmount())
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
    const host = await render(<Thumb item={item} />)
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
    const card = await render(<Thumb item={item} />)
    expect(card.querySelector('img')).toBeNull()
    expect(card.firstElementChild?.className).toContain('aspect-video')
    const detail = await render(<StoreDetailPreview item={item} />)
    expect(detail.querySelector('img')).toBeNull()
    expect(detail.querySelector('[data-testid="store-detail-gallery"]')).toBeNull()
  })

  it('the live fallback of a video theme leaves no broken-picture icon when its poster is missing', async () => {
    const layer = (id: string, config: Record<string, unknown>) => ({
      id,
      kind: 'layer',
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      config,
    })
    const item = {
      ...(await catalogItem('aurora-pulse', [])),
      preview: {
        palette: ['#000000', '#111111', '#222222'],
        style: 'tech',
        motion: 'smooth',
        headline: 'Video',
        subline: '',
        layers_hint: 1,
        design: {
          id: 'video-theme',
          kind: 'theme',
          name: 'Video',
          content: {
            scenes: [
              {
                key: 'starting_soon',
                name: 'Starting soon',
                width: 1920,
                height: 1080,
                layers: [
                  layer('bg', {
                    type: 'video',
                    media: '01hx2k3m4n5p6q7r8s9t0webm1',
                    poster: '01hx2k3m4n5p6q7r8s9t0post1',
                  }),
                ],
              },
            ],
          },
        },
      },
    } as unknown as StoreItem
    const host = await render(<Thumb item={item} />)
    const shadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadow).toBeTruthy()
    // The pack's media is not on this PC before install, so whatever picture the preview tried
    // for the poster must go when it fails to load.
    for (const img of Array.from(shadow!.querySelectorAll('img'))) {
      await act(async () => {
        img.dispatchEvent(new Event('error'))
      })
    }
    expect(shadow!.querySelectorAll('img')).toHaveLength(0)
  })

  it('the card falls back to the live preview when there is no preview picture', async () => {
    const item = await catalogItem('aurora-pulse', [asset('clip.webm', 'media', 'video/webm')])
    const host = await render(<Thumb item={item} />)
    expect(host.querySelector('img')).toBeNull()
    expect(host.firstElementChild?.className).toContain('aspect-video')
    // A picture asset that is not an image is not used either.
    const odd = await catalogItem('aurora-pulse', [asset('a.bin', 'preview', 'application/zip')])
    await act(async () => root!.render(<Thumb item={odd} />))
    expect(host.querySelector('img')).toBeNull()
  })

  it('the card falls back to the live preview when the picture fails to load', async () => {
    const item = await catalogItem('aurora-pulse', [asset('landscape-starting_soon.webp')])
    const host = await render(<Thumb item={item} />)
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

  it('demo mode shows a picture that carries its own image, and drops one that is not an image', async () => {
    useLive.setState({ conn: { client, mode: 'demo' } as never })
    const own = {
      ...asset('p.png', 'preview', 'image/png'),
      url: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E',
    }
    const item = await catalogItem('aurora-pulse', [own])
    const host = await render(<Thumb item={item} />)
    expect(host.querySelector('[data-thumb="picture"]')).not.toBeNull()
    const img = host.querySelector('img')!
    expect(img.getAttribute('src')).toBe(own.url)
    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })
    // No broken icon: the still drawing of its design takes the place.
    expect(host.querySelector('img')).toBeNull()
    expect(host.querySelector('[data-thumb="still"]')).not.toBeNull()
  })

  it('a card is never an empty box: a design draws still, a plugin shows its swatch', async () => {
    const item = await catalogItem('aurora-pulse', [])
    const plugin = {
      ...item,
      kind: 'plugin',
      preview: { ...item.preview, design: null },
    } as StoreItem
    const swatch = await render(<Thumb item={plugin} />)
    expect(swatch.querySelector('[data-thumb="swatch"]')?.textContent).toContain(
      plugin.preview.headline || plugin.title,
    )
    for (const kind of ['alert', 'widget', 'theme'] as const) {
      const d = BUILTINS.find((x) => x.kind === kind)!
      const host = await render(<CardThumb item={null} design={d} />)
      expect(host.querySelector('[data-thumb="still"]'), kind).not.toBeNull()
      expect(host.querySelector('[data-thumb="still"]')!.childElementCount, kind).toBeGreaterThan(0)
    }
  })
})
