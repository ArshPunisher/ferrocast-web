import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FerroClient, type Media, type Widget } from '@ferrocast/api'
import {
  previewMediaUrl,
  recordUploadedMedia,
  refreshClientMedia,
  usePreviewMedia,
} from './media-url'
import { useLive } from './store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mountedRoots = new Set<Root>()

/** Runs a hook in a real component; `result.current` is its latest value. */
function renderHook<P, R>(hook: (props: P) => R, options: { initialProps: P }) {
  const result: { current: R } = { current: undefined as R }
  const host = document.createElement('div')
  const root = createRoot(host)
  mountedRoots.add(root)
  const Probe = ({ props }: { props: P }) => {
    result.current = hook(props)
    return null
  }
  const mounted = { root }
  act(() => root.render(createElement(Probe, { props: options.initialProps })))
  return {
    result,
    rerender: (props: P) => act(() => mounted.root.render(createElement(Probe, { props }))),
    unmount: () => {
      mountedRoots.delete(root)
      act(() => mounted.root.unmount())
    },
  }
}
async function waitFor(check: () => void, ms = 2000): Promise<void> {
  const end = Date.now() + ms
  for (;;) {
    try {
      check()
      return
    } catch (e) {
      if (Date.now() > end) throw e
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10))
      })
    }
  }
}

const client = { mediaUrl: (id: string) => `http://127.0.0.1:1/api/v1/media/${id}?session=s` }
const file = (id: string, url: string): Media =>
  ({ id, kind: 'image', name: 'Doodle.png', bytes: 1, url }) as Media

describe('previewMediaUrl', () => {
  it('sends the session for engine files (their url alone answers 401)', () => {
    expect(previewMediaUrl(client, [file('m1', '/api/v1/media/m1')], 'm1')).toBe(
      'http://127.0.0.1:1/api/v1/media/m1?session=s',
    )
  })

  it('uses inline demo files as they are', () => {
    expect(previewMediaUrl(client, [file('m1', 'data:image/png;base64,AA')], 'm1')).toBe(
      'data:image/png;base64,AA',
    )
  })

  it('still asks the engine for a file the list hasn’t loaded yet', () => {
    expect(previewMediaUrl(client, null, 'm2')).toBe(client.mediaUrl('m2'))
    expect(previewMediaUrl(client, [], null)).toBeNull()
  })
})

const layer = (media: string): Widget =>
  ({
    id: `l-${media}`,
    kind: 'layer',
    x: 0,
    y: 0,
    w: 10,
    h: 10,
    config: { type: 'image', media },
  }) as unknown as Widget

const fakeClient = (list: () => Media[]) => ({
  media: vi.fn(async () => list()),
  mediaUrl: (id: string) => `http://engine/api/v1/media/${id}?session=s`,
})
const connect = (c: unknown) => act(() => useLive.setState({ conn: { client: c } as never }))

describe('usePreviewMedia', () => {
  afterEach(() => {
    act(() => {
      for (const root of mountedRoots) root.unmount()
    })
    mountedRoots.clear()
    act(() => useLive.setState({ conn: null }))
  })

  it('redraws when the URL of a file a layer draws changes, and only then', async () => {
    let files = [file('pic', 'blob:demo/1'), file('other', 'blob:demo/9')]
    const c = fakeClient(() => files)
    connect(c)
    const widgets = [layer('pic')]
    const { result, rerender } = renderHook(
      ({ known }: { known?: readonly Media[] }) => usePreviewMedia(widgets, known),
      {
        initialProps: { known: files as readonly Media[] },
      },
    )
    const first = result.current?.key
    expect(first).toContain('blob:demo/1')
    // An unrelated file arrives: same key, so a playing video is not restarted.
    files = [...files, file('third', 'blob:demo/5')]
    rerender({ known: files })
    expect(result.current?.key).toBe(first)
    // The file the layer draws gets a new URL: the key changes.
    files = [file('pic', 'blob:demo/2'), ...files.slice(1)]
    rerender({ known: files })
    expect(result.current?.key).toContain('blob:demo/2')
    expect(result.current?.key).not.toBe(first)
  })

  it('shares one library request between previews of the same client', async () => {
    const c = fakeClient(() => [file('pic', 'blob:demo/1')])
    connect(c)
    const widgets = [layer('pic')]
    const a = renderHook(() => usePreviewMedia(widgets), { initialProps: null })
    const b = renderHook(() => usePreviewMedia(widgets), { initialProps: null })
    await waitFor(() => expect(a.result.current?.key).toContain('blob:demo/1'))
    await waitFor(() => expect(b.result.current?.key).toContain('blob:demo/1'))
    expect(c.media).toHaveBeenCalledTimes(1)
  })

  it('does not reuse one client’s library after another connects', async () => {
    const a = fakeClient(() => [file('pic', 'blob:from-a')])
    const b = fakeClient(() => [file('pic', '/api/v1/media/pic')])
    connect(a)
    const widgets = [layer('pic')]
    const { result } = renderHook(() => usePreviewMedia(widgets), { initialProps: null })
    await waitFor(() => expect(result.current?.key).toContain('blob:from-a'))
    connect(b)
    await waitFor(() => expect(b.media).toHaveBeenCalled())
    await waitFor(() => expect(result.current?.resolve('pic')).toBe(b.mediaUrl('pic')))
    expect(result.current?.key).not.toContain('blob:from-a')
  })

  it('does not throw synchronously when a minimal client lacks media()', async () => {
    const minimal = {
      mediaUrl: (id: string) => `http://engine/api/v1/media/${id}?session=tok_secret`,
    }
    connect(minimal)
    const { result } = renderHook(() => usePreviewMedia([layer('pic')]), { initialProps: null })
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current?.resolve('pic')).toBe('http://engine/api/v1/media/pic?session=tok_secret')
    expect(result.current?.key).not.toContain('tok_secret')
  })

  it('re-fetches when a new media id is requested while an older request is already in flight', async () => {
    let resolveFirst!: (list: Media[]) => void
    const media = vi
      .fn<() => Promise<Media[]>>()
      .mockImplementationOnce(
        () =>
          new Promise<Media[]>((r) => {
            resolveFirst = r
          }),
      )
      .mockImplementationOnce(async () => [file('m1', 'blob:demo/1'), file('m2', 'blob:demo/2')])
    const c = {
      media,
      mediaUrl: (id: string) => `http://engine/api/v1/media/${id}?session=s`,
    }
    connect(c)

    const a = renderHook(() => usePreviewMedia([layer('m1')]), { initialProps: null })
    // Let the first request actually dispatch before requesting m2.
    await waitFor(() => expect(media).toHaveBeenCalledTimes(1))

    const b = renderHook(() => usePreviewMedia([layer('m1'), layer('m2')]), { initialProps: null })
    await act(async () => {
      resolveFirst([file('m1', 'blob:demo/1')])
    })

    await waitFor(() => expect(a.result.current?.key).toContain('blob:demo/1'))
    await waitFor(() => expect(b.result.current?.key).toContain('blob:demo/2'))
    expect(media).toHaveBeenCalledTimes(2)
  })

  it('does not repeatedly fetch when previews reference a deleted media id', async () => {
    const c = fakeClient(() => [file('pic', 'blob:demo/1')])
    connect(c)

    const a = renderHook(() => usePreviewMedia([layer('gone1')]), { initialProps: null })
    await waitFor(() => expect(c.media).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(a.result.current?.resolve('gone1')).toBe(c.mediaUrl('gone1')))

    // Additional cards mounting with the same deleted id reuse the checked result without re-fetching.
    const b = renderHook(() => usePreviewMedia([layer('gone1')]), { initialProps: null })
    const d = renderHook(() => usePreviewMedia([layer('gone1')]), { initialProps: null })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(b.result.current?.resolve('gone1')).toBe(c.mediaUrl('gone1'))
    expect(d.result.current?.resolve('gone1')).toBe(c.mediaUrl('gone1'))
    expect(c.media).toHaveBeenCalledTimes(1)
  })

  it('refreshes PreviewMedia key and resolved URL when a phone FerroClient rotates its media ticket', async () => {
    let ticketN = 0
    const phone = new FerroClient({
      base: 'https://remote.example/r',
      token: 'fcr_dv_device_secret',
      ticket: async () => ({ ticket: `mt1_${++ticketN}`, expires_in: 300 }),
    })
    connect(phone)

    const known = [file('pic', '/api/v1/media/pic')]
    const { result } = renderHook(() => usePreviewMedia([layer('pic')], known), {
      initialProps: null,
    })

    const initialKey = result.current?.key
    expect(result.current?.resolve('pic')).toBe('https://remote.example/r/api/v1/media/pic')
    expect(initialKey).not.toContain('fcr_dv_device_secret')

    await act(async () => {
      await phone.refreshMediaTicket(0)
    })
    const key1 = result.current?.key
    expect(result.current?.resolve('pic')).toBe(
      'https://remote.example/r/api/v1/media/pic?ticket=mt1_1',
    )
    expect(key1).not.toBe(initialKey)
    expect(key1).not.toContain('mt1_1')

    await act(async () => {
      await phone.refreshMediaTicket(250_000)
    })
    const key2 = result.current?.key
    expect(result.current?.resolve('pic')).toBe(
      'https://remote.example/r/api/v1/media/pic?ticket=mt1_2',
    )
    expect(key2).not.toBe(key1)
    expect(key2).not.toContain('mt1_2')
  })

  it('does not fetch for unmounted probes when a new client connects', async () => {
    const first = fakeClient(() => [file('pic', 'blob:demo/1')])
    connect(first)
    const { result, unmount } = renderHook(() => usePreviewMedia([layer('pic')]), {
      initialProps: null,
    })
    await waitFor(() => expect(result.current?.key).toContain('blob:demo/1'))
    unmount()

    const second = fakeClient(() => [])
    connect(second)
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(second.media).not.toHaveBeenCalled()
  })

  it('does not let an older library response overwrite a newer refreshClientMedia response', async () => {
    let resolveOld!: (list: Media[]) => void
    let resolveNew!: (list: Media[]) => void
    const media = vi
      .fn<() => Promise<Media[]>>()
      .mockImplementationOnce(
        () =>
          new Promise<Media[]>((r) => {
            resolveOld = r
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Media[]>((r) => {
            resolveNew = r
          }),
      )
    const c = {
      media,
      mediaUrl: (id: string) => `http://engine/api/v1/media/${id}?session=s`,
    }
    connect(c)

    const a = renderHook(() => usePreviewMedia([layer('m1')]), { initialProps: null })
    await waitFor(() => expect(media).toHaveBeenCalledTimes(1))

    const refreshPromise = refreshClientMedia(c)
    await waitFor(() => expect(media).toHaveBeenCalledTimes(2))

    let refreshed!: Media[]
    await act(async () => {
      resolveNew([file('m1', 'blob:demo/new'), file('m2', 'blob:demo/2')])
      refreshed = await refreshPromise
    })
    expect(refreshed).toEqual([file('m1', 'blob:demo/new'), file('m2', 'blob:demo/2')])

    // The older request returns later and must not overwrite the newer list or checked IDs.
    await act(async () => {
      resolveOld([file('m1', 'blob:demo/old')])
    })
    await waitFor(() => expect(a.result.current?.resolve('m1')).toBe('blob:demo/new'))

    const b = renderHook(() => usePreviewMedia([layer('m1'), layer('m2')]), {
      initialProps: null,
    })
    await waitFor(() => expect(b.result.current?.resolve('m2')).toBe('blob:demo/2'))
    expect(b.result.current?.resolve('m1')).toBe('blob:demo/new')
    expect(media).toHaveBeenCalledTimes(2)
  })

  it('a mounted preview follows a library refresh and an upload by itself', async () => {
    const media = vi
      .fn<() => Promise<Media[]>>()
      .mockResolvedValueOnce([file('pic', 'blob:demo/old')])
      .mockResolvedValueOnce([file('pic', 'blob:demo/new')])
    const c = {
      media,
      mediaUrl: (id: string) => `http://engine/api/v1/media/${id}?session=s`,
    }
    connect(c)
    const probe = renderHook(() => usePreviewMedia([layer('pic'), layer('up')]), {
      initialProps: null,
    })
    await waitFor(() => expect(probe.result.current?.resolve('pic')).toBe('blob:demo/old'))
    const firstKey = probe.result.current?.key

    // Another screen refreshes the library: nothing re-renders the probe but the refresh itself.
    await act(async () => {
      await refreshClientMedia(c)
    })
    expect(probe.result.current?.resolve('pic')).toBe('blob:demo/new')
    expect(probe.result.current?.key).not.toBe(firstKey)

    // An upload is shown as it is recorded.
    await act(async () => {
      recordUploadedMedia(c, file('up', 'blob:demo/up'))
    })
    expect(probe.result.current?.resolve('up')).toBe('blob:demo/up')
  })

  it('preserves uploads recorded while a library request is in flight', async () => {
    let resolveList!: (list: Media[]) => void
    const media = vi.fn<() => Promise<Media[]>>(
      () =>
        new Promise<Media[]>((r) => {
          resolveList = r
        }),
    )
    const c = {
      media,
      mediaUrl: (id: string) => `http://engine/api/v1/media/${id}?session=s`,
    }
    connect(c)

    const refreshPromise = refreshClientMedia(c)
    await waitFor(() => expect(media).toHaveBeenCalledTimes(1))

    const uploaded = file('up1', 'blob:demo/up1')
    recordUploadedMedia(c, uploaded)

    let refreshed!: Media[]
    await act(async () => {
      resolveList([file('existing', 'blob:demo/existing')])
      refreshed = await refreshPromise
    })
    expect(refreshed).toEqual([file('existing', 'blob:demo/existing'), uploaded])

    const probe = renderHook(() => usePreviewMedia([layer('up1')]), { initialProps: null })
    await waitFor(() => expect(probe.result.current?.key).toContain('blob:demo/up1'))
    expect(probe.result.current?.resolve('up1')).toBe('blob:demo/up1')
    expect(media).toHaveBeenCalledTimes(1)

    // Also verify when entry.list was already populated before a second refresh starts.
    let resolveSecond!: (list: Media[]) => void
    media.mockImplementationOnce(
      () =>
        new Promise<Media[]>((r) => {
          resolveSecond = r
        }),
    )
    const refresh2 = refreshClientMedia(c)
    await waitFor(() => expect(media).toHaveBeenCalledTimes(2))

    const uploaded2 = file('up2', 'blob:demo/up2')
    recordUploadedMedia(c, uploaded2)

    let refreshed2!: Media[]
    await act(async () => {
      resolveSecond([file('existing', 'blob:demo/existing'), uploaded])
      refreshed2 = await refresh2
    })
    expect(refreshed2).toEqual([file('existing', 'blob:demo/existing'), uploaded, uploaded2])

    const probe2 = renderHook(() => usePreviewMedia([layer('up2')]), { initialProps: null })
    await waitFor(() => expect(probe2.result.current?.key).toContain('blob:demo/up2'))
    expect(probe2.result.current?.resolve('up2')).toBe('blob:demo/up2')
    expect(media).toHaveBeenCalledTimes(2)
  })
})
