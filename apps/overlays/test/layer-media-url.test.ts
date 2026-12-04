import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Widget } from '@ferrocast/api/types'
import { createOverlay, type OverlayRuntime } from '../src/runtime'
import { deepAll, overlay, snapshot } from './helpers'

let root: HTMLElement
let rt: OverlayRuntime | null = null

const layer = (id: string, config: Record<string, unknown>): Widget =>
  ({ id, kind: 'layer', x: 0, y: 0, w: 320, h: 180, config }) as unknown as Widget

// The engine's media route needs the session, so the dashboard's previews cannot use the
// overlay's own relative `media/<id>`: the page gives the runtime a resolver instead.
const resolve = (id: string) => `http://127.0.0.1:47960/api/v1/media/${id}?session=s`

beforeEach(() => {
  root = document.createElement('div')
  document.body.appendChild(root)
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe')
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 Chrome/127.0.0.0 Safari/537.36',
  )
})
afterEach(() => {
  rt?.destroy()
  rt = null
  root.remove()
  vi.restoreAllMocks()
})

describe('a layer with a media id in a page that gives the runtime a media resolver', () => {
  it('loads a picture from the resolved URL', () => {
    rt = createOverlay(root, { mediaUrl: resolve })
    rt.apply(
      snapshot({}, overlay([layer('pic', { type: 'image', media: '01hx2k3m4n5p6q7r8s9t0pic01' })])),
    )
    const img = deepAll(root, 'img')[0] as HTMLImageElement
    expect(img.getAttribute('src')).toBe(resolve('01hx2k3m4n5p6q7r8s9t0pic01'))
  })

  it('loads a video, its Mac copy and its poster from the resolved URLs', () => {
    rt = createOverlay(root, { mediaUrl: resolve })
    rt.apply(
      snapshot(
        {},
        overlay([
          layer('vid', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
            poster: '01hx2k3m4n5p6q7r8s9t0post1',
          }),
        ]),
      ),
    )
    const v = deepAll(root, 'video')[0] as HTMLVideoElement
    expect(Array.from(v.querySelectorAll('source')).map((s) => s.getAttribute('src'))).toEqual([
      resolve('01hx2k3m4n5p6q7r8s9t0webm1'),
      resolve('01hx2k3m4n5p6q7r8s9t0mp4a1'),
    ])
    expect(v.getAttribute('poster')).toBe(resolve('01hx2k3m4n5p6q7r8s9t0post1'))
  })

  it('leaves bundled design assets on their own path, and refuses a URL the resolver is not given', () => {
    rt = createOverlay(root, { mediaUrl: resolve })
    rt.apply(
      snapshot(
        {},
        overlay([
          layer('a', { type: 'image', media: 'asset:themes/logo.png' }),
          layer('b', { type: 'image', media: 'https://evil.test/x.png' }),
        ]),
      ),
    )
    const imgs = deepAll(root, 'img') as HTMLImageElement[]
    expect(imgs).toHaveLength(1)
    expect(imgs[0]?.getAttribute('src')).toBe('designs/assets/themes/logo.png')
  })

  it('without a resolver the overlay page keeps its relative media/<id>', () => {
    rt = createOverlay(root, {})
    rt.apply(
      snapshot({}, overlay([layer('pic', { type: 'image', media: '01hx2k3m4n5p6q7r8s9t0pic01' })])),
    )
    expect((deepAll(root, 'img')[0] as HTMLImageElement).getAttribute('src')).toBe(
      'media/01hx2k3m4n5p6q7r8s9t0pic01',
    )
  })
})

describe('a video layer shown as its poster (low motion, e.g. a Store preview)', () => {
  it('drops a poster picture that fails to load instead of leaving a broken-image icon', () => {
    rt = createOverlay(root, { mediaUrl: resolve, lowMotion: true })
    rt.apply(
      snapshot(
        {},
        overlay([
          layer('vid', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            poster: '01hx2k3m4n5p6q7r8s9t0post1',
          }),
        ]),
      ),
    )
    const img = deepAll(root, 'img')[0] as HTMLImageElement
    expect(img.getAttribute('src')).toBe(resolve('01hx2k3m4n5p6q7r8s9t0post1'))
    img.dispatchEvent(new Event('error'))
    expect(deepAll(root, 'img')).toHaveLength(0)
  })
})
