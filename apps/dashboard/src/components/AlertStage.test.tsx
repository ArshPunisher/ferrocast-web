import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  anySample,
  defaultRules,
  renderAlert,
  selectAlert,
  type FerroEvent,
  type Overlay,
  type OverlayState,
} from '@ferrocast/api'
import type { PreviewMedia } from '../lib/media-url'
import { AlertStage, OverlayPreview } from './AlertStage'

let root: Root | null = null

describe('AlertStage blocked preview message (Problem 10)', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
  })

  it('shows emptyMessage instead of mounting a sandbox frame when custom code is invalid', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <AlertStage
          alert={null}
          theme="molten"
          emptyMessage={'Preview paused: custom HTML can\'t use the "onerror" attribute.'}
        />,
      ),
    )

    expect(host.textContent).toContain(
      'Preview paused: custom HTML can\'t use the "onerror" attribute.',
    )
    expect(host.querySelector('iframe')).toBeNull()
  })
})

describe('OverlayPreview incremental state updates (Finding #6)', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
  })

  it('sends state instead of snapshot when only label/goal state updates, preserving Events DOM nodes', async () => {
    const events: FerroEvent[] = [
      {
        id: 'ev-1',
        seq: 1,
        platform: 'twitch',
        channel: null,
        source_id: 's1',
        occurred_at: 1000,
        received_at: 1000,
        origin: 'live',
        kind: {
          type: 'follow',
          actor: {
            platform: 'twitch',
            id: 'u1',
            login: 'alice',
            display_name: 'Alice',
            avatar_url: null,
            color: null,
            badges: [],
            roles: 0,
            anonymous: false,
          },
        },
      },
    ]
    const chat: FerroEvent[] = []
    const baseOverlay: Overlay = {
      id: 'ov-1',
      name: 'Main',
      url: '',
      width: 1920,
      height: 1080,
      updated_at: 0,
      widgets: [
        {
          id: 'w-events',
          kind: 'events',
          x: 40,
          y: 40,
          w: 400,
          h: 300,
          config: { kinds: ['follow'], max_items: 6, theme: 'molten' },
        },
        {
          id: 'w-label',
          kind: 'label',
          x: 500,
          y: 40,
          w: 400,
          h: 64,
          config: { source: 'latest_follower', template: 'Latest: {value}', theme: 'molten' },
        },
      ],
    }
    const baseState: OverlayState = {
      goals: [],
      labels: { 'w-label': 'Latest: LunaLagoon' },
      viewers: {},
      events,
      chat,
      poll: null,
      giveaway: null,
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<OverlayPreview overlay={baseOverlay} state={baseState} />)
    })

    const shadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadow).toBeTruthy()
    const firstEventLi = shadow!.querySelector('.fc-events > li')
    expect(firstEventLi).toBeTruthy()
    expect(shadow!.querySelector('.fc-label-text')?.textContent).toBe('Latest: LunaLagoon')

    // Edit label template and labels map while keeping events/chat arrays unchanged:
    // EventsWidget DOM node must stay identical (no snapshot tear-down).
    const nextOverlay: Overlay = {
      ...baseOverlay,
      widgets: baseOverlay.widgets.map((w) =>
        w.id === 'w-label' && w.kind === 'label'
          ? { ...w, config: { ...w.config, template: 'Newest: {value}' } }
          : w,
      ),
    }
    const nextState: OverlayState = {
      ...baseState,
      labels: { 'w-label': 'Newest: LunaLagoon' },
    }
    await act(async () => {
      root!.render(<OverlayPreview overlay={nextOverlay} state={nextState} />)
    })
    await act(async () => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    })

    expect(shadow!.querySelector('.fc-label-text')?.textContent).toBe('Newest: LunaLagoon')
    expect(shadow!.querySelector('.fc-events > li')).toBe(firstEventLi)

    // When events actually changes, a snapshot updates EventsWidget.
    const secondEvents: FerroEvent[] = [
      ...events,
      {
        ...events[0]!,
        id: 'ev-2',
        seq: 2,
      },
    ]
    await act(async () => {
      root!.render(
        <OverlayPreview overlay={nextOverlay} state={{ ...nextState, events: secondEvents }} />,
      )
    })
    await act(async () => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    })
    expect(shadow!.querySelectorAll('.fc-events > li')).toHaveLength(2)
  })

  it('sends incremental state frames carrying links without resetting EventsWidget DOM nodes', async () => {
    const events: FerroEvent[] = [
      {
        id: 'ev-1',
        seq: 1,
        platform: 'twitch',
        channel: null,
        source_id: 's1',
        occurred_at: 1000,
        received_at: 1000,
        origin: 'live',
        kind: {
          type: 'follow',
          actor: {
            platform: 'twitch',
            id: 'u1',
            login: 'alice',
            display_name: 'Alice',
            avatar_url: null,
            color: null,
            badges: [],
            roles: 0,
            anonymous: false,
          },
        },
      },
    ]
    const chat: FerroEvent[] = []
    const baseOverlay: Overlay = {
      id: 'ov-links',
      name: 'Links',
      url: '',
      width: 1920,
      height: 1080,
      updated_at: 0,
      widgets: [
        {
          id: 'w-events',
          kind: 'events',
          x: 40,
          y: 40,
          w: 400,
          h: 300,
          config: { kinds: ['follow'], max_items: 6, theme: 'molten' },
        },
        {
          id: 'w-soc',
          kind: 'layer',
          x: 40,
          y: 900,
          w: 600,
          h: 60,
          config: { type: 'text', text: '{socials}', color: '#ffffff' },
        },
      ],
    }
    const baseState: OverlayState = {
      goals: [],
      labels: {},
      viewers: {},
      events,
      chat,
      poll: null,
      giveaway: null,
      links: null,
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<OverlayPreview overlay={baseOverlay} state={baseState} />)
    })

    const shadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadow).toBeTruthy()
    const firstEventLi = shadow!.querySelector('.fc-events > li')
    expect(firstEventLi).toBeTruthy()
    expect(shadow!.querySelector('.fc-lt')?.textContent).toBe('twitch.tv/novaplays')

    await act(async () => {
      root!.render(
        <OverlayPreview
          overlay={baseOverlay}
          state={{
            ...baseState,
            links: {
              twitch: 'twitch.tv/realcreator',
              youtube: null,
              kick: null,
              facebook: null,
              discord: null,
              instagram: null,
              x: null,
              tiktok: null,
              website: null,
              custom: [],
              socials: ['twitch.tv/realcreator'],
              channel_name: 'RealCreator',
              next_stream: null,
              next_stream_at: null,
            },
          }}
        />,
      )
    })
    await act(async () => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    })

    expect(shadow!.querySelector('.fc-lt')?.textContent).toBe('twitch.tv/realcreator')
    expect(shadow!.querySelector('.fc-events > li')).toBe(firstEventLi)

    await act(async () => {
      root!.render(<OverlayPreview overlay={baseOverlay} state={{ ...baseState, links: null }} />)
    })
    await act(async () => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    })
    expect(shadow!.querySelector('.fc-lt')?.textContent).toBe('twitch.tv/novaplays')
    expect(shadow!.querySelector('.fc-events > li')).toBe(firstEventLi)
  })

  it('plays testAlert passed on initial mount when OverlayPreview initializes rt (Preview off -> on)', async () => {
    const sample = anySample('follow')!
    const matched = selectAlert(defaultRules(), sample)!
    const rendered = renderAlert('mount-test-1', matched.rule, matched.variation, sample)
    const overlayWithAlerts: Overlay = {
      id: 'ov-alerts-mount',
      name: 'Alerts',
      url: '',
      width: 1920,
      height: 1080,
      updated_at: 0,
      widgets: [
        {
          id: 'w-alerts',
          kind: 'alerts',
          x: 660,
          y: 120,
          w: 600,
          h: 220,
          config: { theme: 'molten', rule_ids: null },
        },
      ],
    }
    const emptyState: OverlayState = {
      goals: [],
      labels: {},
      viewers: {},
      events: [],
      chat: [],
      poll: null,
      giveaway: null,
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <OverlayPreview
          overlay={overlayWithAlerts}
          state={emptyState}
          live={true}
          testAlert={{ key: 1, alert: rendered }}
        />,
      )
    })
    await act(async () => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    })

    const shadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
    expect(shadow).toBeTruthy()
    expect(shadow!.querySelectorAll('.fc-alert-host')).toHaveLength(1)
    const alertHost = shadow!.querySelector('.fc-alert-host')
    expect(alertHost).toBeTruthy()
    const alertCard = alertHost?.shadowRoot?.querySelector('.al, .fa')
    expect(alertCard).toBeTruthy()
    expect(alertCard?.textContent).toContain(rendered.title)
  })

  it('coalesces AlertStage ResizeObserver via rAF and skips updates below 0.005 scale delta', async () => {
    let roCb: ((entries: Array<{ contentRect: { width: number } }>) => void) | null = null
    ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      constructor(cb: (entries: Array<{ contentRect: { width: number } }>) => void) {
        roCb = cb
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    const rafQueue: Array<FrameRequestCallback> = []
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    try {
      await act(async () => {
        root!.render(<AlertStage alert={null} theme="dark" />)
      })

      const stageEl = () => host.querySelector<HTMLElement>('figure .origin-top-left')!
      // Initial scale 1 -> transform undefined
      expect(stageEl().style.transform).toBe('')

      // Burst RO widths before rAF fires -> only ONE rAF scheduled, no sync transform update
      act(() => {
        roCb?.([{ contentRect: { width: 480 } }])
        roCb?.([{ contentRect: { width: 400 } }])
        roCb?.([{ contentRect: { width: 320 } }])
      })
      expect(rafQueue).toHaveLength(1)
      expect(stageEl().style.transform).toBe('')

      await act(async () => {
        while (rafQueue.length) rafQueue.shift()?.(0)
      })
      expect(stageEl().style.transform).toBe('scale(0.5)')

      // Sub-threshold change (321px -> 0.50156, diff < 0.005) keeps scale(0.5) untouched.
      act(() => {
        roCb?.([{ contentRect: { width: 321 } }])
      })
      await act(async () => {
        while (rafQueue.length) rafQueue.shift()?.(0)
      })
      expect(stageEl().style.transform).toBe('scale(0.5)')
    } finally {
      rafSpy.mockRestore()
      cancelSpy.mockRestore()
    }
  })

  it('keeps playing video element and currentTime untouched when an unrelated layer or poster media changes', async () => {
    const canPlaySpy = vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe')
    const uaSpy = vi
      .spyOn(navigator, 'userAgent', 'get')
      .mockReturnValue(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
      )

    const emptyState: OverlayState = {
      goals: [],
      labels: {},
      viewers: {},
      events: [],
      chat: [],
      poll: null,
      giveaway: null,
    }
    const baseOverlay: Overlay = {
      id: 'ov-vid',
      name: 'Video Overlay',
      url: '',
      width: 1920,
      height: 1080,
      updated_at: 0,
      widgets: [
        {
          id: 'vid1',
          kind: 'layer',
          x: 0,
          y: 0,
          w: 1920,
          h: 1080,
          config: { type: 'video', media: 'mwebm1' },
        },
      ],
    }
    const urls: Record<string, string> = {
      mwebm1: 'blob:demo/vid1',
      mpic2: 'blob:demo/pic2',
      mpost1: 'blob:demo/post1',
    }
    const mediaFor = (ids: string[]): PreviewMedia => ({
      resolve: (id) => urls[id] ?? null,
      key: ids.map((id) => `${id}=${urls[id] ?? ''}`).join('|'),
    })

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    try {
      await act(async () => {
        root!.render(
          <OverlayPreview
            overlay={baseOverlay}
            state={emptyState}
            live
            media={mediaFor(['mwebm1'])}
          />,
        )
      })
      const shadow = host.querySelector('[data-overlay-preview] > div')?.shadowRoot
      expect(shadow).toBeTruthy()
      const videoBefore = shadow!.querySelector('video')!
      expect(videoBefore).toBeTruthy()
      videoBefore.currentTime = 12.5

      // Adding an unrelated image layer changes PreviewMedia.key without recreating the video.
      const withImage: Overlay = {
        ...baseOverlay,
        widgets: [
          ...baseOverlay.widgets,
          {
            id: 'pic2',
            kind: 'layer',
            x: 40,
            y: 40,
            w: 320,
            h: 180,
            config: { type: 'image', media: 'mpic2' },
          },
        ],
      }
      await act(async () => {
        root!.render(
          <OverlayPreview
            overlay={withImage}
            state={emptyState}
            live
            media={mediaFor(['mwebm1', 'mpic2'])}
          />,
        )
      })
      await act(async () => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
      })
      const videoAfterAdd = shadow!.querySelector('video')!
      expect(videoAfterAdd).toBe(videoBefore)
      expect(videoAfterAdd.currentTime).toBe(12.5)
      expect(shadow!.querySelector('img')?.getAttribute('src')).toBe('blob:demo/pic2')

      // Adding a poster on the video layer updates the poster attribute in place too.
      const withPoster: Overlay = {
        ...withImage,
        widgets: withImage.widgets.map((w) =>
          w.id === 'vid1' && w.kind === 'layer' && w.config.type === 'video'
            ? { ...w, config: { ...w.config, poster: 'mpost1' } }
            : w,
        ),
      }
      await act(async () => {
        root!.render(
          <OverlayPreview
            overlay={withPoster}
            state={emptyState}
            live
            media={mediaFor(['mwebm1', 'mpost1', 'mpic2'])}
          />,
        )
      })
      await act(async () => {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
      })
      const videoAfterPoster = shadow!.querySelector('video')!
      expect(videoAfterPoster).toBe(videoBefore)
      expect(videoAfterPoster.currentTime).toBe(12.5)
      expect(videoAfterPoster.getAttribute('poster')).toBe('blob:demo/post1')
    } finally {
      canPlaySpy.mockRestore()
      uaSpy.mockRestore()
    }
  })
})
