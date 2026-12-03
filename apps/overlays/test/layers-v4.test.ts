import { readFileSync, readdirSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FX_PRESETS, TEXT_ANIMS } from '@ferrocast/api/design'
import type { Widget } from '@ferrocast/api/types'
import { createOverlay, type OverlayRuntime } from '../src/runtime'
import { FX_PALETTE, drawFx } from '../src/design/fx'
import { deepAll, frame, overlay, snapshot } from './helpers'

let root: HTMLElement
let rt: OverlayRuntime
let animateCalls: { el: Element; kf: Keyframe[]; opts: KeyframeAnimationOptions }[]
const realAnimate = Element.prototype.animate

const layerWidget = (
  id: string,
  config: Record<string, unknown>,
  opts: Partial<Omit<Widget, 'id' | 'kind' | 'config'>> = {},
): Widget =>
  ({
    id,
    kind: 'layer',
    x: 100,
    y: 100,
    w: 640,
    h: 360,
    ...opts,
    config,
  }) as unknown as Widget

function setup(lowMotion = false): void {
  rt?.destroy()
  root.replaceChildren()
  rt = createOverlay(root, { send: () => undefined, audio: true, lowMotion })
}

function collectSourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectSourceFiles(full))
    else if (/\.(ts|tsx|js|jsx|css)$/.test(entry.name)) out.push(full)
  }
  return out
}

beforeEach(() => {
  vi.useFakeTimers()
  document.body.replaceChildren()
  root = document.createElement('div')
  document.body.appendChild(root)
  animateCalls = []
  ;(Element.prototype as unknown as { animate: unknown }).animate = function (
    this: Element,
    kf: Keyframe[],
    opts: KeyframeAnimationOptions,
  ) {
    animateCalls.push({ el: this, kf, opts })
    return {
      cancel() {},
      pause() {},
      play() {},
      playState: 'running',
      effect: { getTiming: () => ({ iterations: opts.iterations ?? 1 }) },
    } as unknown as Animation
  }
  setup(false)
})

afterEach(() => {
  rt?.destroy()
  vi.useRealTimers()
  vi.restoreAllMocks()
  ;(Element.prototype as unknown as { animate: unknown }).animate = realAnimate
})

describe('video layer', () => {
  beforeEach(() => {
    // jsdom says AppleWebKit and cannot play anything; a video layer is judged as Chrome/OBS would.
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe')
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
    )
  })

  it('renders <video> with the WebM first and the HEVC Mac copy behind it, and applies video props', () => {
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
            poster: '01hx2k3m4n5p6q7r8s9t0post1',
            fit: 'cover',
            radius: 24,
            loop: false,
            muted: false,
            volume: 0.4,
            playback_rate: 1.5,
            hue: 90,
          }),
        ]),
      ),
    )

    const wrap = deepAll(root, '.fc-w-layer[data-type="video"]')[0] as HTMLElement
    const video = deepAll(root, 'video')[0] as HTMLVideoElement
    expect(wrap).toBeDefined()
    expect(video).toBeDefined()
    expect(video.playsInline).toBe(true)
    expect(video.hasAttribute('playsinline')).toBe(true)
    expect(video.autoplay).toBe(true)
    expect(video.hasAttribute('autoplay')).toBe(true)

    const sources = Array.from(video.querySelectorAll('source'))
    expect(sources).toHaveLength(2)
    expect(sources[0]?.hasAttribute('type')).toBe(false)
    expect(sources[0]?.src).toContain('01hx2k3m4n5p6q7r8s9t0webm1')
    expect(sources[1]?.getAttribute('type')).toBe('video/mp4; codecs="hvc1"')
    expect(sources[1]?.src).toContain('01hx2k3m4n5p6q7r8s9t0mp4a1')

    expect(video.poster).toContain('01hx2k3m4n5p6q7r8s9t0post1')
    expect(video.getAttribute('poster')).toContain('01hx2k3m4n5p6q7r8s9t0post1')
    expect(video.loop).toBe(false)
    expect(video.muted).toBe(false)
    expect(video.volume).toBe(0.4)
    expect(video.playbackRate).toBe(1.5)
    expect(video.style.objectFit).toBe('cover')
    expect(video.style.filter).toBe('hue-rotate(90deg)')
    expect(wrap.style.borderRadius).toBe('24px')
  })

  it('in Safari or the Mac app the Mac copy goes first, because WebM alpha is not drawn there', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
    )
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
          }),
        ]),
      ),
    )
    const sources = Array.from(
      (deepAll(root, 'video')[0] as HTMLVideoElement).querySelectorAll('source'),
    )
    expect(sources.map((s) => s.src.split('/').pop())).toEqual([
      '01hx2k3m4n5p6q7r8s9t0mp4a1',
      '01hx2k3m4n5p6q7r8s9t0webm1',
    ])
    expect(sources[0]?.getAttribute('type')).toBe('video/mp4; codecs="hvc1"')
  })

  it('defaults loop and muted to true and drops untrusted video sources', () => {
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid-def', {
            type: 'video',
            media: 'asset:themes/loop.webm',
          }),
          layerWidget('vid-bad', {
            type: 'video',
            media: 'https://evil.test/video.webm',
            alt_media: 'javascript:alert(1)',
          }),
        ]),
      ),
    )

    const wraps = deepAll(root, '.fc-w-layer[data-type="video"]') as HTMLElement[]
    const videos = deepAll(root, 'video') as HTMLVideoElement[]
    expect(wraps).toHaveLength(2)
    expect(videos).toHaveLength(1)
    expect(videos[0]?.loop).toBe(true)
    expect(videos[0]?.muted).toBe(true)
    expect(videos[0]?.querySelector('source')?.src).toContain('designs/assets/themes/loop.webm')
    expect(videos[0]?.querySelector('source')?.getAttribute('type')).toBe('video/webm')
    expect(wraps[1]?.querySelector('video')).toBeNull()
    expect(wraps[1]?.children).toHaveLength(0)
  })

  it('refuses untrusted poster urls on a video with a valid source', () => {
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid-bad-http-poster', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            alt_media: 'javascript:alert(1)',
            poster: 'https://evil.test/poster.png',
          }),
          layerWidget('vid-bad-js-poster', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm2',
            poster: 'javascript:alert(1)',
          }),
        ]),
      ),
    )

    const videos = deepAll(root, 'video') as HTMLVideoElement[]
    expect(videos).toHaveLength(2)
    for (const [i, id] of ['01hx2k3m4n5p6q7r8s9t0webm1', '01hx2k3m4n5p6q7r8s9t0webm2'].entries()) {
      const video = videos[i]
      if (!video) throw new Error(`missing rendered video ${i}`)
      const sources = Array.from(video.querySelectorAll('source'))
      expect(sources).toHaveLength(1)
      expect(sources[0]?.src).toContain(id)
      expect(video.hasAttribute('poster')).toBe(false)
      expect(video.getAttribute('poster')).toBeNull()
    }
  })

  it('shows poster only with no autoplay when lowMotion is enabled', () => {
    setup(true)
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid-low', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
            poster: '01hx2k3m4n5p6q7r8s9t0post1',
            fit: 'cover',
            radius: 16,
            hue: -30,
          }),
          layerWidget('vid-low-noposter', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm2',
          }),
        ]),
      ),
    )

    expect(deepAll(root, 'video')).toHaveLength(0)
    const imgs = deepAll(root, 'img') as HTMLImageElement[]
    expect(imgs).toHaveLength(1)
    expect(imgs[0]?.src).toContain('01hx2k3m4n5p6q7r8s9t0post1')
    expect(imgs[0]?.style.objectFit).toBe('cover')
    expect(imgs[0]?.style.filter).toBe('hue-rotate(-30deg)')
  })

  it('does not set autoplay or call play when hidden, then starts playback when shown', () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    try {
      rt.apply(
        snapshot(
          {},
          overlay([
            layerWidget('vid1', {
              type: 'video',
              media: '01hx2k3m4n5p6q7r8s9t0webm1',
              muted: false,
            }),
          ]),
        ),
      )

      const firstVideo = deepAll(root, 'video')[0] as HTMLVideoElement
      expect(firstVideo).toBeDefined()
      expect(firstVideo.autoplay).toBe(true)
      expect(playSpy).toHaveBeenCalledTimes(1)

      rt.setVisible(false)
      playSpy.mockClear()

      rt.apply(
        frame(
          'config',
          overlay([
            layerWidget('vid1', {
              type: 'video',
              media: '01hx2k3m4n5p6q7r8s9t0webm2',
              muted: false,
            }),
          ]),
        ),
      )

      const nextVideo = deepAll(root, 'video')[0] as HTMLVideoElement
      expect(nextVideo).toBeDefined()
      expect(nextVideo).not.toBe(firstVideo)
      expect(nextVideo.autoplay).toBe(false)
      expect(nextVideo.hasAttribute('autoplay')).toBe(false)
      expect(playSpy).not.toHaveBeenCalled()

      rt.setVisible(true)
      expect(playSpy).toHaveBeenCalledTimes(1)
      expect(playSpy.mock.instances[0]).toBe(nextVideo)
      expect(nextVideo.autoplay).toBe(true)
      expect(nextVideo.hasAttribute('autoplay')).toBe(true)
    } finally {
      playSpy.mockRestore()
    }
  })

  it('a finished one-shot video is not replayed by a repeated visible notice', () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    try {
      rt.apply(
        snapshot(
          {},
          overlay([
            layerWidget('vid1', {
              type: 'video',
              media: '01hx2k3m4n5p6q7r8s9t0webm1',
              loop: false,
            }),
          ]),
        ),
      )
      playSpy.mockClear()
      // Already on air: another "visible" must leave the (ended) clip alone.
      rt.setVisible(true)
      expect(playSpy).not.toHaveBeenCalled()
      // Hidden then shown again is a real return: it resumes.
      rt.setVisible(false)
      rt.setVisible(true)
      expect(playSpy).toHaveBeenCalledTimes(1)
    } finally {
      playSpy.mockRestore()
    }
  })

  it('omits unverified type for library media IDs and avoids guessing codecs', () => {
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid-mp4-primary', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0mp4only',
          }),
          layerWidget('vid-mp4-asset', {
            type: 'video',
            media: 'asset:themes/bg.mp4',
            alt_media: '01hx2k3m4n5p6q7r8s9t0mac1',
          }),
        ]),
      ),
    )

    const videos = deepAll(root, 'video') as HTMLVideoElement[]
    expect(videos).toHaveLength(2)

    const primaryOnly = videos[0]?.querySelectorAll('source')
    expect(primaryOnly).toHaveLength(1)
    expect(primaryOnly?.[0]?.src).toContain('01hx2k3m4n5p6q7r8s9t0mp4only')
    expect(primaryOnly?.[0]?.hasAttribute('type')).toBe(false)
    expect(primaryOnly?.[0]?.getAttribute('type')).toBeNull()

    const withAsset = videos[1]?.querySelectorAll('source')
    expect(withAsset).toHaveLength(2)
    expect(withAsset?.[0]?.src).toContain('designs/assets/themes/bg.mp4')
    expect(withAsset?.[0]?.getAttribute('type')).toBe('video/mp4')
    expect(withAsset?.[1]?.src).toContain('01hx2k3m4n5p6q7r8s9t0mac1')
    expect(withAsset?.[1]?.getAttribute('type')).toBe('video/mp4; codecs="hvc1"')
  })

  it('renders the configured poster in normal mode when no video source is selected', () => {
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid-poster-only', {
            type: 'video',
            media: '',
            poster: '01hx2k3m4n5p6q7r8s9t0post1',
            fit: 'cover',
            radius: 16,
            hue: -30,
          }),
        ]),
      ),
    )

    const wrap = deepAll(root, '.fc-w-layer[data-type="video"]')[0] as HTMLElement
    expect(deepAll(root, 'video')).toHaveLength(0)
    const imgs = deepAll(root, 'img') as HTMLImageElement[]
    expect(imgs).toHaveLength(1)
    expect(imgs[0]?.src).toContain('01hx2k3m4n5p6q7r8s9t0post1')
    expect(imgs[0]?.style.objectFit).toBe('cover')
    expect(imgs[0]?.style.filter).toBe('hue-rotate(-30deg)')
    expect(wrap.style.borderRadius).toBe('16px')

    // Adding a video replaces the poster image with <video>, and clearing both sources restores it.
    rt.apply(
      frame(
        'config',
        overlay([
          layerWidget('vid-poster-only', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            poster: '01hx2k3m4n5p6q7r8s9t0post1',
            fit: 'contain',
          }),
        ]),
      ),
    )
    expect(deepAll(root, 'img')).toHaveLength(0)
    const video = deepAll(root, 'video')[0] as HTMLVideoElement
    expect(video).toBeDefined()
    expect(video.poster).toContain('01hx2k3m4n5p6q7r8s9t0post1')

    rt.apply(
      frame(
        'config',
        overlay([
          layerWidget('vid-poster-only', {
            type: 'video',
            media: '',
            poster: '01hx2k3m4n5p6q7r8s9t0post2',
            fit: 'fill',
          }),
        ]),
      ),
    )
    expect(deepAll(root, 'video')).toHaveLength(0)
    const restoredImgs = deepAll(root, 'img') as HTMLImageElement[]
    expect(restoredImgs).toHaveLength(1)
    expect(restoredImgs[0]?.src).toContain('01hx2k3m4n5p6q7r8s9t0post2')
    expect(restoredImgs[0]?.style.objectFit).toBe('fill')

    rt.apply(
      frame(
        'config',
        overlay([
          layerWidget('vid-poster-only', {
            type: 'video',
            media: '',
          }),
        ]),
      ),
    )
    expect(deepAll(root, 'video')).toHaveLength(0)
    expect(deepAll(root, 'img')).toHaveLength(0)
  })

  it('does not autoplay or call play() when a video layer is created while hidden, then starts when shown', () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    try {
      // 1. Source starts hidden before the initial snapshot arrives.
      rt.setVisible(false)
      rt.apply(
        snapshot(
          {},
          overlay([
            layerWidget('vid-init', {
              type: 'video',
              media: '01hx2k3m4n5p6q7r8s9t0webm1',
              muted: false,
            }),
          ]),
        ),
      )

      const initVideo = deepAll(root, 'video')[0] as HTMLVideoElement
      expect(initVideo).toBeDefined()
      expect(initVideo.autoplay).toBe(false)
      expect(initVideo.hasAttribute('autoplay')).toBe(false)
      expect(playSpy).not.toHaveBeenCalled()

      // 2. While still hidden, a config frame adds a brand-new video layer.
      rt.apply(
        frame(
          'config',
          overlay([
            layerWidget('vid-init', {
              type: 'video',
              media: '01hx2k3m4n5p6q7r8s9t0webm1',
              muted: false,
            }),
            layerWidget('vid-added', {
              type: 'video',
              media: '01hx2k3m4n5p6q7r8s9t0webm2',
              muted: false,
            }),
          ]),
        ),
      )

      const videos = deepAll(root, 'video') as HTMLVideoElement[]
      expect(videos).toHaveLength(2)
      expect(videos[1]?.autoplay).toBe(false)
      expect(videos[1]?.hasAttribute('autoplay')).toBe(false)
      expect(playSpy).not.toHaveBeenCalled()

      // Showing the source starts playback on both videos.
      rt.setVisible(true)
      expect(playSpy).toHaveBeenCalledTimes(2)
      expect(videos[0]?.autoplay).toBe(true)
      expect(videos[1]?.autoplay).toBe(true)
    } finally {
      playSpy.mockRestore()
    }
  })

  it('keeps video muted when ctx.audio is false even if the layer sets muted: false', () => {
    rt.destroy()
    root.replaceChildren()
    rt = createOverlay(root, { audio: false, lowMotion: false })
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid-silent', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            muted: false,
            volume: 0.8,
          }),
        ]),
      ),
    )

    const video = deepAll(root, 'video')[0] as HTMLVideoElement
    expect(video).toBeDefined()
    expect(video.muted).toBe(true)
    expect(video.hasAttribute('muted')).toBe(true)

    rt.apply(
      frame(
        'config',
        overlay([
          layerWidget('vid-silent', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            muted: false,
            volume: 0.9,
          }),
        ]),
      ),
    )
    expect(video.muted).toBe(true)
    expect(video.hasAttribute('muted')).toBe(true)
  })

  it('updates media via setMediaUrl without restarting unrelated or healthy ticket-rotated videos', () => {
    let ticket = ''
    let picVer = 1
    rt.destroy()
    root.replaceChildren()
    rt = createOverlay(root, {
      audio: false,
      lowMotion: false,
      mediaUrl: (id) => {
        if (id === '01hx2k3m4n5p6q7r8s9t0pic01') return `blob:pic/${picVer}`
        return `https://remote.example/r/api/v1/media/${id}${ticket ? `?ticket=${ticket}` : ''}`
      },
    })
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
          }),
          layerWidget('pic1', {
            type: 'image',
            media: '01hx2k3m4n5p6q7r8s9t0pic01',
          }),
        ]),
      ),
    )

    const vidInitial = deepAll(root, 'video')[0] as HTMLVideoElement
    expect(vidInitial.querySelector('source')?.getAttribute('src')).toBe(
      'https://remote.example/r/api/v1/media/01hx2k3m4n5p6q7r8s9t0webm1',
    )

    // Unauthenticated video gets its first ticket -> updates source in place.
    ticket = 'mt1_1'
    rt.setMediaUrl((id) => {
      if (id === '01hx2k3m4n5p6q7r8s9t0pic01') return `blob:pic/${picVer}`
      return `https://remote.example/r/api/v1/media/${id}?ticket=${ticket}`
    })
    const vidWithTicket = deepAll(root, 'video')[0] as HTMLVideoElement
    expect(vidWithTicket.querySelector('source')?.getAttribute('src')).toBe(
      'https://remote.example/r/api/v1/media/01hx2k3m4n5p6q7r8s9t0webm1?ticket=mt1_1',
    )

    // Simulate healthy loaded playback, then rotate ticket and update unrelated pic1:
    // vid1 keeps the exact same <video> element and currentTime.
    Object.defineProperty(vidWithTicket, 'readyState', { value: 4, configurable: true })
    vidWithTicket.currentTime = 11.5
    ticket = 'mt1_2'
    picVer = 2
    rt.setMediaUrl((id) => {
      if (id === '01hx2k3m4n5p6q7r8s9t0pic01') return `blob:pic/${picVer}`
      return `https://remote.example/r/api/v1/media/${id}?ticket=${ticket}`
    })

    const vidAfter = deepAll(root, 'video')[0] as HTMLVideoElement
    const picAfter = deepAll(root, 'img')[0] as HTMLImageElement
    expect(vidAfter).toBe(vidWithTicket)
    expect(vidAfter.currentTime).toBe(11.5)
    expect(picAfter.getAttribute('src')).toBe('blob:pic/2')
  })

  it('refreshes video poster on ticket rotation independently of video health without restarting video', () => {
    let ticket = 'mt1_1'
    rt.destroy()
    root.replaceChildren()
    rt = createOverlay(root, {
      audio: false,
      lowMotion: false,
      mediaUrl: (id) => `https://remote.example/r/api/v1/media/${id}?ticket=${ticket}`,
    })
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
            poster: '01hx2k3m4n5p6q7r8s9t0post1',
          }),
        ]),
      ),
    )

    const vidBefore = deepAll(root, 'video')[0] as HTMLVideoElement
    const sourcesBefore = Array.from(vidBefore.querySelectorAll('source'))
    expect(vidBefore.getAttribute('poster')).toBe(
      'https://remote.example/r/api/v1/media/01hx2k3m4n5p6q7r8s9t0post1?ticket=mt1_1',
    )

    // Video loaded cleanly while the poster fetch may have failed; rotating the ticket refreshes
    // the poster URL without recreating <video> or replacing its <source> nodes.
    Object.defineProperty(vidBefore, 'readyState', { value: 4, configurable: true })
    vidBefore.currentTime = 11.5
    ticket = 'mt1_2'
    rt.setMediaUrl((id) => `https://remote.example/r/api/v1/media/${id}?ticket=${ticket}`)

    const vidAfter = deepAll(root, 'video')[0] as HTMLVideoElement
    const sourcesAfter = Array.from(vidAfter.querySelectorAll('source'))
    expect(vidAfter).toBe(vidBefore)
    expect(vidAfter.currentTime).toBe(11.5)
    expect(sourcesAfter).toHaveLength(2)
    expect(sourcesAfter[0]).toBe(sourcesBefore[0])
    expect(sourcesAfter[1]).toBe(sourcesBefore[1])
    expect(sourcesAfter[0]?.getAttribute('src')).toBe(
      'https://remote.example/r/api/v1/media/01hx2k3m4n5p6q7r8s9t0webm1?ticket=mt1_1',
    )
    expect(vidAfter.poster).toBe(
      'https://remote.example/r/api/v1/media/01hx2k3m4n5p6q7r8s9t0post1?ticket=mt1_2',
    )
    expect(vidAfter.getAttribute('poster')).toBe(
      'https://remote.example/r/api/v1/media/01hx2k3m4n5p6q7r8s9t0post1?ticket=mt1_2',
    )
  })
})

describe('no node re-create on drag or resize', () => {
  it('keeps identical <img> and <video> elements without resetting currentTime or sources', () => {
    const baseImg = layerWidget('img1', {
      type: 'image',
      media: '01hx2k3m4n5p6q7r8s9t0pic01',
      fit: 'cover',
      radius: 8,
    })
    const baseVid = layerWidget('vid1', {
      type: 'video',
      media: '01hx2k3m4n5p6q7r8s9t0webm1',
      alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
      poster: '01hx2k3m4n5p6q7r8s9t0post1',
      fit: 'contain',
      radius: 0,
      loop: true,
      muted: true,
      volume: 1,
      playback_rate: 1,
      hue: 0,
    })
    rt.apply(snapshot({}, overlay([baseImg, baseVid])))

    const imgWrap = deepAll(root, '.fc-w-layer[data-type="image"]')[0] as HTMLElement
    const vidWrap = deepAll(root, '.fc-w-layer[data-type="video"]')[0] as HTMLElement
    const imgBefore = deepAll(root, 'img')[0] as HTMLImageElement
    const vidBefore = deepAll(root, 'video')[0] as HTMLVideoElement
    const sourcesBefore = Array.from(vidBefore.querySelectorAll('source'))
    vidBefore.currentTime = 14.25

    const imgReplace = vi.spyOn(imgWrap, 'replaceChildren')
    const vidReplace = vi.spyOn(vidWrap, 'replaceChildren')

    // Simulate dragging/resizing/opacity edit plus non-source config changes.
    rt.apply(
      frame(
        'config',
        overlay([
          layerWidget(
            'img1',
            {
              type: 'image',
              media: '01hx2k3m4n5p6q7r8s9t0pic01',
              fit: 'contain',
              radius: 20,
            },
            { x: 240, y: 180, w: 700, h: 420, opacity: 0.75, rotation: 5 },
          ),
          layerWidget(
            'vid1',
            {
              type: 'video',
              media: '01hx2k3m4n5p6q7r8s9t0webm1',
              alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
              poster: '01hx2k3m4n5p6q7r8s9t0post1',
              fit: 'cover',
              radius: 18,
              loop: false,
              muted: false,
              volume: 0.5,
              playback_rate: 1.25,
              hue: -45,
            },
            { x: 300, y: 220, w: 960, h: 540, opacity: 0.8 },
          ),
        ]),
      ),
    )

    const imgAfter = deepAll(root, 'img')[0] as HTMLImageElement
    const vidAfter = deepAll(root, 'video')[0] as HTMLVideoElement
    const sourcesAfter = Array.from(vidAfter.querySelectorAll('source'))

    expect(imgAfter === imgBefore).toBe(true)
    expect(vidAfter === vidBefore).toBe(true)
    expect(sourcesAfter[0] === sourcesBefore[0]).toBe(true)
    expect(sourcesAfter[1] === sourcesBefore[1]).toBe(true)
    expect(vidAfter.currentTime).toBe(14.25)
    expect(imgReplace).not.toHaveBeenCalled()
    expect(vidReplace).not.toHaveBeenCalled()
    expect(imgWrap.style.left).toBe('240px')
    expect(imgWrap.style.borderRadius).toBe('20px')
    expect(imgAfter.style.objectFit).toBe('contain')
    expect(vidWrap.style.left).toBe('300px')
    expect(vidWrap.style.width).toBe('960px')
    expect(vidWrap.style.opacity).toBe('0.8')
    expect(vidWrap.style.borderRadius).toBe('18px')
    expect(vidAfter.style.objectFit).toBe('cover')
    expect(vidAfter.style.filter).toBe('hue-rotate(-45deg)')
    expect(vidAfter.muted).toBe(false)
    expect(vidAfter.loop).toBe(false)
    expect(vidAfter.volume).toBe(0.5)
    expect(vidAfter.playbackRate).toBe(1.25)

    // Changing the actual media source replaces the element.
    rt.apply(
      frame(
        'config',
        overlay([
          baseImg,
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm2',
          }),
        ]),
      ),
    )
    expect(deepAll(root, 'video')[0] === vidBefore).toBe(false)
  })

  it('updates or clears video poster in place and updates lowMotion poster <img>', () => {
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
            poster: '01hx2k3m4n5p6q7r8s9t0post1',
          }),
        ]),
      ),
    )

    const vidWrap = deepAll(root, '.fc-w-layer[data-type="video"]')[0] as HTMLElement
    const vidBefore = deepAll(root, 'video')[0] as HTMLVideoElement
    const sourcesBefore = Array.from(vidBefore.querySelectorAll('source'))
    vidBefore.currentTime = 9.5
    const vidReplace = vi.spyOn(vidWrap, 'replaceChildren')

    rt.apply(
      frame(
        'config',
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
            poster: '01hx2k3m4n5p6q7r8s9t0post2',
          }),
        ]),
      ),
    )

    const vidAfterChange = deepAll(root, 'video')[0] as HTMLVideoElement
    const sourcesAfter = Array.from(vidAfterChange.querySelectorAll('source'))
    expect(vidAfterChange).toBe(vidBefore)
    expect(sourcesAfter).toHaveLength(2)
    expect(sourcesAfter[0]).toBe(sourcesBefore[0])
    expect(sourcesAfter[1]).toBe(sourcesBefore[1])
    expect(vidAfterChange.currentTime).toBe(9.5)
    expect(vidReplace).not.toHaveBeenCalled()
    expect(vidAfterChange.poster).toContain('01hx2k3m4n5p6q7r8s9t0post2')
    expect(vidAfterChange.getAttribute('poster')).toContain('01hx2k3m4n5p6q7r8s9t0post2')

    rt.apply(
      frame(
        'config',
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            alt_media: '01hx2k3m4n5p6q7r8s9t0mp4a1',
          }),
        ]),
      ),
    )

    const vidAfterClear = deepAll(root, 'video')[0] as HTMLVideoElement
    expect(vidAfterClear).toBe(vidBefore)
    expect(vidAfterClear.currentTime).toBe(9.5)
    expect(vidReplace).not.toHaveBeenCalled()
    expect(vidAfterClear.hasAttribute('poster')).toBe(false)
    expect(vidAfterClear.getAttribute('poster')).toBeNull()

    // In lowMotion mode, poster edits still update or remove the fallback <img>.
    setup(true)
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            poster: '01hx2k3m4n5p6q7r8s9t0post1',
          }),
        ]),
      ),
    )
    expect((deepAll(root, 'img')[0] as HTMLImageElement).src).toContain(
      '01hx2k3m4n5p6q7r8s9t0post1',
    )

    rt.apply(
      frame(
        'config',
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
            poster: '01hx2k3m4n5p6q7r8s9t0post2',
          }),
        ]),
      ),
    )
    const updatedImg = deepAll(root, 'img') as HTMLImageElement[]
    expect(updatedImg).toHaveLength(1)
    expect(updatedImg[0]?.src).toContain('01hx2k3m4n5p6q7r8s9t0post2')

    rt.apply(
      frame(
        'config',
        overlay([
          layerWidget('vid1', {
            type: 'video',
            media: '01hx2k3m4n5p6q7r8s9t0webm1',
          }),
        ]),
      ),
    )
    expect(deepAll(root, 'img')).toHaveLength(0)
  })
})

describe('text_anim on text layers and LabelWidget', () => {
  it('animates letters/text for TextAnim effects and honours lowMotion', () => {
    const labelWidget: Widget = {
      id: 'lbl1',
      kind: 'label',
      x: 40,
      y: 40,
      w: 360,
      h: 72,
      config: {
        source: 'latest_follower',
        template: '{value}',
        theme: 'molten',
        text_anim: 'bounce',
      },
    }

    rt.apply(
      snapshot(
        { labels: { lbl1: 'Nova' } },
        overlay([
          layerWidget('txt1', {
            type: 'text',
            text: 'Starting',
            text_anim: 'cascade',
          }),
          labelWidget,
        ]),
      ),
    )

    const textChars = deepAll(root, '.fc-layer-text .ch')
    const labelChars = deepAll(root, '.fc-label-text .ch')
    expect(textChars).toHaveLength(8)
    expect(labelChars).toHaveLength(4)
    expect((deepAll(root, '.fc-layer-text .fc-lt')[0] as HTMLElement).textContent).toBe('Starting')
    expect((deepAll(root, '.fc-label-text')[0] as HTMLElement).textContent).toBe('Nova')
    expect(animateCalls.some((c) => textChars.includes(c.el))).toBe(true)
    expect(animateCalls.some((c) => labelChars.includes(c.el))).toBe(true)

    // Every non-none TextAnim plays cleanly across both widgets without throwing.
    for (const anim of TEXT_ANIMS.filter((a) => a !== 'none')) {
      animateCalls = []
      rt.apply(
        frame(
          'config',
          overlay([
            layerWidget('txt1', { type: 'text', text: 'Go live', text_anim: anim }),
            {
              ...labelWidget,
              config: { ...labelWidget.config, text_anim: anim },
            },
          ]),
        ),
      )
      vi.advanceTimersByTime(60)
      const curTextContainer = deepAll(root, '.fc-layer-text .fc-lt')[0]
      const curTextTargets: Element[] = [
        ...(curTextContainer ? [curTextContainer] : []),
        ...deepAll(root, '.fc-layer-text .ch'),
      ]
      const curLabelContainer = deepAll(root, '.fc-label-text')[0]
      const curLabelTargets: Element[] = [
        ...(curLabelContainer ? [curLabelContainer] : []),
        ...deepAll(root, '.fc-label-text .ch'),
      ]
      expect(curTextContainer, `${anim} text container`).toBeDefined()
      expect(curLabelContainer, `${anim} label container`).toBeDefined()
      expect(curTextTargets.length, `${anim} text targets`).toBeGreaterThan(1)
      expect(curLabelTargets.length, `${anim} label targets`).toBeGreaterThan(1)
      expect(
        animateCalls.some((c) => curTextTargets.includes(c.el)),
        `${anim} animates text layer`,
      ).toBe(true)
      expect(
        animateCalls.some((c) => curLabelTargets.includes(c.el)),
        `${anim} animates LabelWidget`,
      ).toBe(true)
    }

    // Reduced / low motion disables text motion animations.
    setup(true)
    animateCalls = []
    rt.apply(
      snapshot(
        { labels: { lbl1: 'Calm' } },
        overlay([
          layerWidget('txt1', {
            type: 'text',
            text: 'Still text',
            text_anim: 'cascade',
          }),
          labelWidget,
        ]),
      ),
    )
    expect(animateCalls).toHaveLength(0)
    expect(deepAll(root, '.fc-label-text .ch') as HTMLElement[]).toHaveLength(0)
    expect((deepAll(root, '.fc-label-text')[0] as HTMLElement).textContent).toBe('Calm')
  })

  it('resumes only in-progress letter animations when hiding and showing an overlay, leaving finished ones alone', () => {
    interface TrackedAnim {
      state: 'idle' | 'running' | 'paused' | 'finished'
      pauseCalls: number
      playCalls: number
      el: Element
      cancel(): void
      pause(): void
      play(): void
      readonly playState: string
      effect: { getTiming: () => { iterations: number } }
    }
    const tracked: TrackedAnim[] = []
    ;(Element.prototype as unknown as { animate: unknown }).animate = function (
      this: Element,
      _kf: Keyframe[],
      opts: KeyframeAnimationOptions,
    ) {
      const anim: TrackedAnim = {
        state: 'running',
        pauseCalls: 0,
        playCalls: 0,
        el: this,
        cancel() {
          this.state = 'idle'
        },
        pause() {
          this.pauseCalls += 1
          this.state = 'paused'
        },
        play() {
          this.playCalls += 1
          this.state = 'running'
        },
        get playState() {
          return this.state
        },
        effect: { getTiming: () => ({ iterations: opts.iterations ?? 1 }) },
      }
      tracked.push(anim)
      return anim as unknown as Animation
    }

    rt.apply(
      snapshot(
        {},
        overlay([layerWidget('txt1', { type: 'text', text: 'Hi!', text_anim: 'cascade' })]),
      ),
    )
    const firstRun = tracked.filter((a) => a.el.classList.contains('ch'))
    expect(firstRun).toHaveLength(3)

    // Once Cascade finishes, hiding and showing the overlay must not pause or rewind it.
    for (const a of firstRun) a.state = 'finished'
    rt.setVisible(false)
    rt.setVisible(true)
    for (const a of firstRun) {
      expect(a.pauseCalls).toBe(0)
      expect(a.playCalls).toBe(0)
      expect(a.playState).toBe('finished')
    }

    // Mid-stagger: completed letters stay untouched while still-running letters pause and resume.
    tracked.length = 0
    rt.apply(
      frame(
        'config',
        overlay([layerWidget('txt2', { type: 'text', text: 'Go!', text_anim: 'cascade' })]),
      ),
    )
    const secondRun = tracked.filter((a) => a.el.classList.contains('ch'))
    expect(secondRun).toHaveLength(3)
    secondRun[0]!.state = 'finished'

    rt.setVisible(false)
    expect(secondRun[0]!.pauseCalls).toBe(0)
    expect(secondRun[0]!.playState).toBe('finished')
    expect(secondRun[1]!.pauseCalls).toBe(1)
    expect(secondRun[1]!.playState).toBe('paused')
    expect(secondRun[2]!.pauseCalls).toBe(1)
    expect(secondRun[2]!.playState).toBe('paused')

    rt.setVisible(true)
    expect(secondRun[0]!.playCalls).toBe(0)
    expect(secondRun[0]!.playState).toBe('finished')
    expect(secondRun[1]!.playCalls).toBe(1)
    expect(secondRun[1]!.playState).toBe('running')
    expect(secondRun[2]!.playCalls).toBe(1)
    expect(secondRun[2]!.playState).toBe('running')

    // Once resumed letters finish, another hide/show cycle leaves them alone too.
    for (const a of secondRun) a.state = 'finished'
    rt.setVisible(false)
    rt.setVisible(true)
    expect(secondRun[1]!.playCalls).toBe(1)
    expect(secondRun[2]!.playCalls).toBe(1)
  })

  it('letters that enter one by one finish entering before their text motion starts, and a layer without an entrance keeps the old timing', () => {
    // The text motion (Cascade) is baked with `fill: both`; the layer's letter entrance is not.
    const firstTextMotionDelay = (): number | null => {
      const chars = deepAll(root, '.fc-layer-text .ch')
      const calls = animateCalls.filter((c) => chars.includes(c.el) && c.opts.fill === 'both')
      return calls.length ? Math.min(...calls.map((c) => Number(c.opts.delay))) : null
    }
    const show = (anim: Record<string, unknown>) => {
      rt.apply(
        snapshot(
          {},
          overlay([
            layerWidget('lt', {
              type: 'text',
              text: 'Hello',
              split: 'letters',
              text_anim: 'cascade',
              anim,
            }),
          ]),
        ),
      )
    }
    // Five letters enter 45 ms apart, 560 ms each: the last one lands at 4 x 45 + 560 = 740 ms.
    show({ in: 'fade', delay_ms: 0 })
    const entrance = animateCalls.filter(
      (c) => c.opts.fill === 'backwards' && c.opts.duration === 560,
    )
    expect(entrance).toHaveLength(5)
    expect(firstTextMotionDelay()).toBe(740)

    // No entrance: the text motion keeps its own start, 300 ms after the delay.
    setup(false)
    animateCalls = []
    show({ in: 'none', delay_ms: 100 })
    expect(firstTextMotionDelay()).toBe(400)
  })

  it('renders character targets and plays Cascade for Gradient and Chrome text effects as well as plain text', () => {
    rt.apply(
      snapshot(
        {},
        overlay([
          layerWidget('grad', {
            type: 'text',
            text: 'Go live',
            effect: 'gradient',
            text_anim: 'cascade',
          }),
          layerWidget('chr', {
            type: 'text',
            text: 'Chrome',
            effect: 'chrome',
            text_anim: 'cascade',
          }),
          layerWidget('plain', {
            type: 'text',
            text: 'Plain',
            text_anim: 'cascade',
          }),
          layerWidget('words', {
            type: 'text',
            text: 'Two words',
            effect: 'gradient',
            split: 'words',
          }),
          layerWidget('flat', {
            type: 'text',
            text: 'Flat',
            effect: 'gradient',
          }),
        ]),
      ),
    )

    const textLayers = deepAll(root, '.fc-layer-text')
    expect(textLayers).toHaveLength(5)
    const [gradEl, chrEl, plainEl, wordsEl, flatEl] = textLayers as HTMLElement[]
    expect(gradEl!.classList.contains('fx-gradient')).toBe(true)
    expect(chrEl!.classList.contains('fx-chrome')).toBe(true)

    const gradLt = gradEl!.querySelector('.fc-lt') as HTMLElement
    const chrLt = chrEl!.querySelector('.fc-lt') as HTMLElement
    const plainLt = plainEl!.querySelector('.fc-lt') as HTMLElement
    const wordsLt = wordsEl!.querySelector('.fc-lt') as HTMLElement
    const flatLt = flatEl!.querySelector('.fc-lt') as HTMLElement

    expect(gradLt.dataset.split).toBe('letters')
    expect(chrLt.dataset.split).toBe('letters')
    expect(plainLt.dataset.split).toBe('letters')
    expect(wordsLt.dataset.split).toBe('words')
    expect(flatLt.dataset.split).toBeUndefined()

    const gradChars = Array.from(gradLt.querySelectorAll('.ch'))
    const chrChars = Array.from(chrLt.querySelectorAll('.ch'))
    const plainChars = Array.from(plainLt.querySelectorAll('.ch'))
    expect(gradChars).toHaveLength(6)
    expect(chrChars).toHaveLength(6)
    expect(plainChars).toHaveLength(5)
    expect(gradChars.every((c) => animateCalls.some((call) => call.el === c))).toBe(true)
    expect(chrChars.every((c) => animateCalls.some((call) => call.el === c))).toBe(true)
    expect(plainChars.every((c) => animateCalls.some((call) => call.el === c))).toBe(true)

    expect(wordsLt.querySelectorAll('.w')).toHaveLength(2)
    expect(wordsLt.querySelectorAll('.ch')).toHaveLength(0)
    expect(flatLt.textContent).toBe('Flat')

    const decorCss = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/decor.css'),
      'utf8',
    )
    expect(decorCss).toContain(".fc-lt[data-split='letters'] .ch")
    expect(decorCss).toContain(".fc-lt[data-split='words'] .w")
  })
})

describe('hype_train label with text_anim', () => {
  const train = (level: number, events: number, remaining_ms: number) => ({
    active: true,
    level,
    events,
    contributors: 2,
    latest_actor: 'Nova',
    remaining_ms,
    ends_at: Date.now() + remaining_ms,
    warmup_count: events,
    threshold: 3,
  })
  const trainLabel = (text_anim: string, template = 'Hype Lv.{level} ({count}) {timer}'): Widget =>
    ({
      id: 'wl',
      kind: 'label',
      x: 40,
      y: 40,
      w: 360,
      h: 72,
      config: { source: 'hype_train', template, theme: 'molten', text_anim },
    }) as unknown as Widget

  it('plays the animation once, not on every countdown tick, and again when the train changes', () => {
    rt.apply(
      snapshot({ label_trains: { wl: train(1, 3, 60_000) } }, overlay([trainLabel('bounce')])),
    )
    const textEl = deepAll(root, '.fc-label-text')[0] as HTMLElement
    const chars = deepAll(root, '.fc-label-text .ch')
    expect(textEl.textContent).toBe('Hype Lv.1 (3) 01:00')
    const played = animateCalls.length
    expect(played).toBeGreaterThan(0)

    // Ten seconds of countdown: the digits change, the animation does not restart.
    vi.advanceTimersByTime(10_000)
    expect(textEl.textContent).toBe('Hype Lv.1 (3) 00:50')
    expect(animateCalls.length).toBe(played)
    const after = deepAll(root, '.fc-label-text .ch')
    expect(after).toHaveLength(chars.length)
    expect(after.every((c, i) => c === chars[i])).toBe(true)

    // A new event (level and count change) is a real change: it plays again.
    rt.apply(frame('state', { label_trains: { wl: train(2, 4, 65_000) } }))
    expect(textEl.textContent).toBe('Hype Lv.2 (4) 01:05')
    expect(animateCalls.length).toBeGreaterThan(played)
  })

  it('still counts down visibly when the template is only the timer', () => {
    rt.apply(
      snapshot(
        { label_trains: { wl: train(1, 3, 60_000) } },
        overlay([trainLabel('bounce', '{timer}')]),
      ),
    )
    const textEl = deepAll(root, '.fc-label-text')[0] as HTMLElement
    const played = animateCalls.length
    expect(played).toBeGreaterThan(0)
    vi.advanceTimersByTime(3_000)
    expect(textEl.textContent).toBe('00:57')
    expect(animateCalls.length).toBe(played)
  })

  it('replays the entrance on a timer-only hype_train label when level, events, or latest actor changes', () => {
    rt.apply(
      snapshot(
        { label_trains: { wl: train(1, 3, 60_000) } },
        overlay([trainLabel('bounce', '{timer}')]),
      ),
    )
    const textEl = deepAll(root, '.fc-label-text')[0] as HTMLElement
    const played = animateCalls.length
    expect(played).toBeGreaterThan(0)

    vi.advanceTimersByTime(3_000)
    expect(textEl.textContent).toBe('00:57')
    expect(animateCalls.length).toBe(played)

    rt.apply(frame('state', { label_trains: { wl: train(2, 3, 65_000) } }))
    expect(textEl.textContent).toBe('01:05')
    expect(animateCalls.length).toBeGreaterThan(played)
    const afterLevel = animateCalls.length

    rt.apply(frame('state', { label_trains: { wl: train(2, 4, 65_000) } }))
    expect(animateCalls.length).toBeGreaterThan(afterLevel)
    const afterEvents = animateCalls.length

    rt.apply(
      frame('state', { label_trains: { wl: { ...train(2, 4, 65_000), latest_actor: 'Aria' } } }),
    )
    expect(animateCalls.length).toBeGreaterThan(afterEvents)
  })

  it('rebuilds the letters when the countdown changes width (hour to minutes)', () => {
    rt.apply(
      snapshot({ label_trains: { wl: train(1, 3, 3_601_000) } }, overlay([trainLabel('bounce')])),
    )
    const textEl = deepAll(root, '.fc-label-text')[0] as HTMLElement
    expect(textEl.textContent).toBe('Hype Lv.1 (3) 1:00:01')
    const played = animateCalls.length
    expect(played).toBeGreaterThan(0)
    vi.advanceTimersByTime(2_000)
    expect(textEl.textContent).toBe('Hype Lv.1 (3) 59:59')
    expect(
      deepAll(root, '.fc-label-text .ch')
        .map((c) => c.textContent)
        .join(''),
    ).toBe('HypeLv.1(3)59:59')
    expect(animateCalls.length).toBe(played)

    // Further ticks reuse the rebuilt letters; forced animation or train changes still replay.
    vi.advanceTimersByTime(1_000)
    expect(textEl.textContent).toBe('Hype Lv.1 (3) 59:58')
    expect(animateCalls.length).toBe(played)

    rt.apply(frame('config', overlay([trainLabel('pop')])))
    expect(animateCalls.length).toBeGreaterThan(played)
    const afterForce = animateCalls.length

    rt.apply(frame('state', { label_trains: { wl: train(2, 4, 60_000) } }))
    expect(animateCalls.length).toBeGreaterThan(afterForce)
  })
})

const NEW_PRESETS = ['confetti', 'embers', 'snow', 'sparkles'] as const

describe('fx presets parity & renderer safety checks', () => {
  it('matches engine FX_PRESETS list and draws new presets cleanly without shadowBlur', () => {
    // The engine list (crates/core/src/layer.rs FX_PRESETS), copied here so the check also runs
    // when the engine repo is not checked out beside this one (CI).
    expect([...FX_PRESETS]).toEqual([
      'hex',
      'nightdrive',
      'wasteland',
      'circuit',
      'tunnel',
      'dunes',
      'forge',
      'arena',
      'coderain',
      'orbit',
      'sonar',
      ...NEW_PRESETS,
    ])

    // Read the checked-in engine fixture (copied from crates/core/src/layer.rs) so parity stays
    // independent of any adjacent engine checkout.
    const fixturePath = resolve(
      dirname(fileURLToPath(import.meta.url)),
      'fixtures/layer-fx-presets.rs',
    )
    const rs = readFileSync(fixturePath, 'utf8')
    const block = /pub const FX_PRESETS:[^=]*=\s*\[([\s\S]*?)\];/.exec(rs)?.[1] ?? ''
    const enginePresets = [...block.matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1])
    expect([...FX_PRESETS]).toEqual(enginePresets)

    // Exercise drawFx across all presets on a strict mock context that forbids shadowBlur.
    for (const preset of FX_PRESETS) {
      let draws = 0
      const grad = { addColorStop() {} }
      const g = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        globalAlpha: 1,
        set shadowBlur(_v: number) {
          throw new Error('shadowBlur must not be set in drawFx')
        },
        get shadowBlur() {
          return 0
        },
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        scale() {},
        beginPath() {},
        closePath() {},
        moveTo() {},
        lineTo() {},
        stroke() {
          draws += 1
        },
        fill() {
          draws += 1
        },
        arc() {},
        ellipse() {},
        fillRect() {
          draws += 1
        },
        strokeRect() {
          draws += 1
        },
        fillText() {},
        drawImage() {
          draws += 1
        },
        createLinearGradient: () => grad,
        createRadialGradient: () => grad,
      } as unknown as CanvasRenderingContext2D

      drawFx(preset, {
        g,
        w: 1920,
        h: 1080,
        t: 2.5,
        beat: 0.6,
        bands: Array.from({ length: 24 }, () => 0.4),
        p: FX_PALETTE[preset],
        density: 2,
      })
      expect(draws, preset).toBeGreaterThan(0)
      // The new particle presets stay cheap even at the highest density (they cap their count).
      if ((NEW_PRESETS as readonly string[]).includes(preset)) {
        expect(draws, `${preset} particle cap`).toBeLessThanOrEqual(400)
      }
    }
  })

  it('keeps every sparkle in place from one frame to the next (the layout does not depend on which ones are lit)', () => {
    const w = 1920
    const h = 1080
    const centres = (t: number): { x: number; y: number }[] => {
      let path: [number, number][] = []
      const pts: { x: number; y: number }[] = []
      const noop = () => undefined
      const grad = { addColorStop: noop }
      const g = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        globalAlpha: 1,
        save: noop,
        restore: noop,
        beginPath: () => {
          path = []
        },
        moveTo: (x: number, y: number) => {
          path = [[x, y]]
        },
        lineTo: (x: number, y: number) => {
          path.push([x, y])
        },
        closePath: () => {
          const p0 = path[0]
          const p2 = path[2]
          if (path.length === 8 && p0 && p2) {
            pts.push({ x: p0[0], y: p2[1] })
          }
          path = []
        },
        fill: noop,
        stroke: noop,
        arc: noop,
        fillRect: noop,
        drawImage: noop,
        createLinearGradient: () => grad,
        createRadialGradient: () => grad,
      } as unknown as CanvasRenderingContext2D
      drawFx('sparkles', {
        g,
        w,
        h,
        t,
        beat: 0,
        bands: [],
        p: FX_PALETTE.sparkles,
        density: 1,
      })
      return pts
    }
    const axisDist = (a: number, b: number, span: number) => {
      const d = Math.abs(a - b)
      return Math.min(d, span - d)
    }
    let drawnSomewhere = 0
    let prev = centres(0)
    for (let step = 1; step <= 1500; step++) {
      const cur = centres(step * 0.01)
      // A sparkle that is lit in both frames moved by a hair; only the ones that just
      // switched on or off may be missing from the other frame (a few per 10 ms step).
      const unmatched = cur.filter(
        (p) => !prev.some((q) => axisDist(q.x, p.x, w) < 3 && axisDist(q.y, p.y, h) < 3),
      )
      expect(unmatched.length, `frame ${step}`).toBeLessThanOrEqual(3)
      drawnSomewhere += cur.length
      prev = cur
    }
    expect(drawnSomewhere).toBeGreaterThan(1000)
  })

  it('wraps sparkle y coordinates inside [0, h) and particle x coordinates inside [0, w) at t=0, t=1500 and t=36000', () => {
    const w = 1920
    const h = 1080
    const times = [0, 1500, 36000]

    for (const t of times) {
      let path: [number, number][] = []
      const sparkleCoords: { x: number; y: number }[] = []
      const noop = () => undefined
      const grad = { addColorStop: noop }
      const g = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        globalAlpha: 1,
        save: noop,
        restore: noop,
        beginPath: () => {
          path = []
        },
        moveTo: (x: number, y: number) => {
          path = [[x, y]]
        },
        lineTo: (x: number, y: number) => {
          path.push([x, y])
        },
        closePath: () => {
          const p0 = path[0]
          const p2 = path[2]
          if (path.length === 8 && p0 && p2) {
            sparkleCoords.push({ x: p0[0], y: p2[1] })
          }
          path = []
        },
        fill: noop,
        stroke: noop,
        arc: noop,
        fillRect: noop,
        drawImage: noop,
        createLinearGradient: () => grad,
        createRadialGradient: () => grad,
      } as unknown as CanvasRenderingContext2D

      drawFx('sparkles', {
        g,
        w,
        h,
        t,
        beat: 0,
        bands: [],
        p: FX_PALETTE.sparkles,
        density: 1,
      })

      expect(sparkleCoords.length, `sparkles drawn at t=${t}`).toBeGreaterThan(0)
      for (const pt of sparkleCoords) {
        expect(pt.x, `sparkle x at t=${t}`).toBeGreaterThanOrEqual(0)
        expect(pt.x, `sparkle x at t=${t}`).toBeLessThan(w)
        expect(pt.y, `sparkle y at t=${t}`).toBeGreaterThanOrEqual(0)
        expect(pt.y, `sparkle y at t=${t}`).toBeLessThan(h)
      }
    }

    for (const preset of ['confetti', 'embers', 'snow'] as const) {
      for (const t of times) {
        const xs: number[] = []
        const noop = () => undefined
        const grad = { addColorStop: noop }
        let skippedSnowBg = preset !== 'snow'
        const g = {
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
          globalAlpha: 1,
          save: noop,
          restore: noop,
          translate: (x: number) => xs.push(x),
          rotate: noop,
          scale: noop,
          beginPath: noop,
          closePath: noop,
          moveTo: noop,
          lineTo: noop,
          fill: noop,
          stroke: noop,
          arc: (x: number) => xs.push(x),
          fillRect: (x: number) => {
            if (preset === 'snow') {
              if (!skippedSnowBg) {
                skippedSnowBg = true
                return
              }
              xs.push(x)
            }
          },
          drawImage: noop,
          createLinearGradient: () => grad,
          createRadialGradient: () => grad,
        } as unknown as CanvasRenderingContext2D

        drawFx(preset, {
          g,
          w,
          h,
          t,
          beat: 0,
          bands: [],
          p: FX_PALETTE[preset],
          density: 1,
        })

        expect(xs.length, `${preset} particles drawn at t=${t}`).toBeGreaterThan(0)
        for (const x of xs) {
          expect(x, `${preset} x at t=${t}`).toBeGreaterThanOrEqual(0)
          expect(x, `${preset} x at t=${t}`).toBeLessThan(w)
        }
      }
    }
  })

  it('has no shadowBlur or backdrop-filter anywhere in apps/overlays/src', () => {
    const srcDir = resolve(dirname(fileURLToPath(import.meta.url)), '../src')
    const files = collectSourceFiles(srcDir)
    expect(files.length).toBeGreaterThan(10)
    for (const file of files) {
      const content = readFileSync(file, 'utf8')
      expect(content, `${file} contains shadowBlur`).not.toContain('shadowBlur')
      expect(content, `${file} contains backdrop-filter`).not.toContain('backdrop-filter')
    }
  })

  it('does not read external engine checkouts outside this repository in overlays tests', () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const pkgRoot = resolve(testDir, '..')
    const repoRoot = resolve(testDir, '../../..')
    // A path in code (not in a comment) leaves the repository when it resolves outside.
    const isOutsideRel = (rel: string, pathSep = sep): boolean =>
      rel === '..' || rel.startsWith(`..${pathSep}`) || isAbsolute(rel)
    const splitSpec = (spec: string): string[] =>
      spec.includes('\\') && !/^[A-Za-z]:/.test(spec) ? spec.split(/\\+/) : [spec]
    const leaves = (fromDir: string, ...parts: string[]): boolean => {
      const normalized = parts.flatMap(splitSpec)
      const rel = relative(repoRoot, resolve(fromDir, ...normalized))
      return isOutsideRel(rel)
    }
    const stripComments = (code: string): string =>
      code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    const relativeSpecs = (code: string): string[] =>
      [...code.matchAll(/(['"`])(\.{1,2}(?:\/|\\)[^'"`\n]*)\1/g)].map((m) => m[2] as string)
    const parseCallArgs = (code: string, openIdx: number): string[] | null => {
      const args: string[] = []
      let depth = 1
      let start = openIdx + 1
      let quote: string | null = null
      for (let i = openIdx + 1; i < code.length; i += 1) {
        const ch = code[i]
        if (ch === undefined) break
        if (quote) {
          if (ch === '\\') {
            i += 1
            continue
          }
          if (ch === quote) quote = null
          continue
        }
        if (ch === "'" || ch === '"' || ch === '`') {
          quote = ch
          continue
        }
        if (ch === '(' || ch === '[' || ch === '{') {
          depth += 1
        } else if (ch === ')' || ch === ']' || ch === '}') {
          depth -= 1
          if (depth === 0) {
            args.push(code.slice(start, i).trim())
            return args
          }
        } else if (ch === ',' && depth === 1) {
          args.push(code.slice(start, i).trim())
          start = i + 1
        }
      }
      return null
    }
    const literalArg = (arg: string): string | null => {
      const m = /^(['"`])([\s\S]*)\1$/.exec(arg)
      if (!m) return null
      const body = m[2] ?? ''
      if (m[1] === '`' && body.includes('${')) return null
      return body.replace(/\\\\/g, '\\')
    }
    const outsideRefs = (code: string, fromDir: string): string[] => {
      const clean = stripComments(code)
      const bad: string[] = []
      for (const spec of relativeSpecs(clean)) {
        if (leaves(fromDir, spec)) bad.push(spec)
      }
      const dirVars = new Map<string, string>()
      const callRe = /(?:^|[^.\w$])(?:(?:path|posix|win32)\.)?(resolve|join)\s*\(/g
      for (const m of clean.matchAll(callRe)) {
        const matchIdx = m.index ?? 0
        const full = m[0]
        const openIdx = matchIdx + full.length - 1
        const args = parseCallArgs(clean, openIdx)
        if (!args || args.length === 0) continue
        const first = args[0] ?? ''
        const firstLit = literalArg(first)
        let baseDir = fromDir
        let segArgs = args
        if (firstLit === null) {
          segArgs = args.slice(1)
          if (/process\.cwd\(\)/.test(first)) baseDir = pkgRoot
          else {
            const known = dirVars.get(first)
            if (known) baseDir = known
          }
        }
        const parts: string[] = []
        let hasLiteral = false
        let hasDynamic = false
        for (const a of segArgs) {
          const lit = literalArg(a)
          if (lit !== null) {
            hasLiteral = true
            parts.push(lit)
          } else {
            hasDynamic = true
            parts.push('_')
          }
        }
        if (!hasLiteral) continue
        const callStart = /^[rjwp]/.test(full) ? matchIdx : matchIdx + 1
        const before = clean.slice(0, callStart)
        const assign = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*$/.exec(before)
        if (assign?.[1] && !hasDynamic) {
          dirVars.set(assign[1], resolve(baseDir, ...parts.flatMap(splitSpec)))
        }
        if (leaves(baseDir, ...parts)) bad.push(`${m[1] ?? 'path'}(${args.join(', ')})`)
      }
      const urlRe = /\bnew\s+URL\s*\(/g
      for (const m of clean.matchAll(urlRe)) {
        const openIdx = (m.index ?? 0) + m[0].length - 1
        const args = parseCallArgs(clean, openIdx)
        if (!args || args.length < 2) continue
        if (!/import\.meta\.url/.test(args[1] ?? '')) continue
        const spec = literalArg(args[0] ?? '')
        if (spec && leaves(fromDir, spec)) bad.push(`new URL(${args[0]}, ${args[1]})`)
      }
      const tplRe = /`(\$\{[^}]+\})([\\/][^`\n]*)`/g
      for (const m of clean.matchAll(tplRe)) {
        const baseExpr = m[1] ?? ''
        const suffix = (m[2] ?? '').replace(/^[\\/]+/, '')
        const baseDir = /process\.cwd\(\)/.test(baseExpr) ? pkgRoot : fromDir
        if (leaves(baseDir, suffix)) bad.push(m[0])
      }
      return bad
    }

    // The check itself: inside the repo passes, outside fails (including Windows separators and
    // composed resolve/join calls), and comments do not count. Sample calls are built from parts
    // so this file's own scan does not see them as paths it reads.
    const up = (n: number, ...rest: string[]): string => [...Array(n).fill('..'), ...rest].join('/')
    expect(leaves(testDir, up(3, 'packages', 'api', 'src', 'design'))).toBe(false)
    expect(leaves(testDir, up(1, 'src', 'styles', 'decor.css'))).toBe(false)
    expect(leaves(testDir, up(4, 'ferrocast', 'docs', 'API.md'))).toBe(true)
    expect(isOutsideRel('..', '\\')).toBe(true)
    const winOutside = ['..', 'ferrocast', 'docs', 'API.md'].join('\\')
    expect(isOutsideRel(winOutside, '\\')).toBe(true)
    expect(isOutsideRel(winOutside, '/')).toBe(false)
    expect(isOutsideRel('..a', '\\')).toBe(false)

    const q = "'"
    const sample = `// ${q}${up(4, 'x')}${q}\nimport a from ${q}${up(1, 'src', 'a')}${q}`
    expect(relativeSpecs(stripComments(sample))).toEqual([up(1, 'src', 'a')])
    expect(outsideRefs(sample, testDir)).toEqual([])

    const resolveName = 'resolve'
    const joinName = 'join'
    const composedOutside = `readFileSync(${resolveName}(testDir, ${Array(4).fill(`${q}..${q}`).join(', ')}, ${q}ferrocast${q}, ${q}presets.rs${q}), 'utf8')`
    const composedInside = `readFileSync(${joinName}(testDir, ${q}..${q}, ${q}src${q}, ${q}styles${q}, ${q}decor.css${q}), 'utf8')`
    const chainedOutside = [
      `const root = ${resolveName}(testDir, ${Array(3).fill(`${q}..${q}`).join(', ')})`,
      `readFileSync(${joinName}(root, ${q}..${q}, ${q}ferrocast${q}, ${q}presets.rs${q}), 'utf8')`,
    ].join('\n')
    expect(outsideRefs(composedOutside, testDir)).toHaveLength(1)
    expect(outsideRefs(composedInside, testDir)).toEqual([])
    expect(outsideRefs(chainedOutside, testDir)).toHaveLength(1)

    const files = collectSourceFiles(testDir)
    expect(files.length).toBeGreaterThan(5)
    for (const file of files) {
      const code = readFileSync(file, 'utf8')
      expect(outsideRefs(code, dirname(file)), `${file} reaches outside the repo`).toEqual([])
    }
  })
})
