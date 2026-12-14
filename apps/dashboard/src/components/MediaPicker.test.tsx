import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Suspense, act, startTransition, use, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ApiError, type Media } from '@ferrocast/api'
import { currentToasts, dismissToast } from '@ferrocast/ui'
import { useLive } from '../lib/store'
import { MediaPicker, checkUpload } from './MediaPicker'

let root: Root | null = null

function setSelectValue(el: HTMLSelectElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
  set.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('MediaPicker deferred upload callbacks', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  it('calls the latest onChange and onUploaded after re-render while an upload is in flight', async () => {
    let resolveUpload!: (m: Media) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )
    useLive.setState({ conn: { client: { upload } } as never })

    const oldOnChange = vi.fn()
    const oldOnUploaded = vi.fn()
    const newOnChange = vi.fn()
    const newOnUploaded = vi.fn()

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <MediaPicker
          kind="video"
          value={null}
          media={[]}
          onChange={oldOnChange}
          onUploaded={oldOnUploaded}
        />,
      )
    })

    const fileInput = host.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['video-bytes'], 'intro.mp4', { type: 'video/mp4' })
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(1)
    expect(oldOnChange).not.toHaveBeenCalled()

    await act(async () => {
      root!.render(
        <MediaPicker
          kind="video"
          value={null}
          media={[]}
          onChange={newOnChange}
          onUploaded={newOnUploaded}
        />,
      )
    })

    const uploaded: Media = {
      id: 'vid-uploaded-1',
      kind: 'video',
      name: 'intro.mp4',
      bytes: 11,
      url: '/media/vid-uploaded-1',
    }
    await act(async () => {
      resolveUpload(uploaded)
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(oldOnChange).not.toHaveBeenCalled()
    expect(oldOnUploaded).not.toHaveBeenCalled()
    expect(newOnUploaded).toHaveBeenCalledTimes(1)
    expect(newOnUploaded).toHaveBeenCalledWith(uploaded)
    expect(newOnChange).toHaveBeenCalledTimes(1)
    expect(newOnChange).toHaveBeenCalledWith('vid-uploaded-1')
  })

  it('does not overwrite a newer controlled selection changed while an upload is pending, while still adding it to the library', async () => {
    let resolveUpload!: (m: Media) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )
    useLive.setState({ conn: { client: { upload } } as never })

    const oldOnChange = vi.fn()
    const oldOnUploaded = vi.fn()
    const newOnChange = vi.fn()
    const newOnUploaded = vi.fn()

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <MediaPicker
          kind="video"
          value={null}
          media={[]}
          onChange={oldOnChange}
          onUploaded={oldOnUploaded}
        />,
      )
    })

    const fileInput = host.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['video-bytes'], 'intro.mp4', { type: 'video/mp4' })
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(1)

    const existing: Media[] = [
      { id: 'existing-1', kind: 'video', name: 'existing.mp4', bytes: 10, url: '/m/e1' },
    ]
    await act(async () => {
      root!.render(
        <MediaPicker
          kind="video"
          value="existing-1"
          media={existing}
          onChange={newOnChange}
          onUploaded={newOnUploaded}
        />,
      )
    })

    const uploaded: Media = {
      id: 'vid-uploaded-controlled',
      kind: 'video',
      name: 'intro.mp4',
      bytes: 11,
      url: '/media/vid-uploaded-controlled',
    }
    await act(async () => {
      resolveUpload(uploaded)
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(oldOnChange).not.toHaveBeenCalled()
    expect(oldOnUploaded).not.toHaveBeenCalled()
    expect(newOnUploaded).toHaveBeenCalledTimes(1)
    expect(newOnUploaded).toHaveBeenCalledWith(uploaded)
    expect(newOnChange).not.toHaveBeenCalled()
    expect((host.querySelector('select') as HTMLSelectElement).value).toBe('existing-1')
  })

  it('does not overwrite a library selection made after upload starts, while still calling onUploaded', async () => {
    let resolveUpload!: (m: Media) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )
    useLive.setState({ conn: { client: { upload } } as never })

    const library: Media[] = [
      { id: 'vid-1', kind: 'video', name: 'first.mp4', bytes: 10, url: '/m/1' },
      { id: 'vid-2', kind: 'video', name: 'second.webm', bytes: 20, url: '/m/2' },
    ]
    const onChangeSpy = vi.fn()
    const onUploadedSpy = vi.fn()

    function Harness() {
      const [value, setValue] = useState<string | null>('vid-1')
      const [media, setMedia] = useState<Media[]>(library)
      return (
        <MediaPicker
          kind="video"
          value={value}
          media={media}
          onChange={(id) => {
            onChangeSpy(id)
            setValue(id)
          }}
          onUploaded={(m) => {
            onUploadedSpy(m)
            setMedia((prev) => [...prev, m])
          }}
        />
      )
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(<Harness />)
    })

    const select = host.querySelector('select') as HTMLSelectElement
    const fileInput = host.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['video-bytes'], 'slow.mp4', { type: 'video/mp4' })
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(1)

    await act(async () => {
      setSelectValue(select, 'vid-2')
    })
    expect(select.value).toBe('vid-2')
    expect(onChangeSpy).toHaveBeenCalledTimes(1)
    expect(onChangeSpy).toHaveBeenCalledWith('vid-2')

    // Even switching back to the original value still has a newer selection revision.
    await act(async () => {
      setSelectValue(select, 'vid-1')
    })
    expect(select.value).toBe('vid-1')

    const uploaded: Media = {
      id: 'vid-uploaded-2',
      kind: 'video',
      name: 'slow.mp4',
      bytes: 11,
      url: '/media/vid-uploaded-2',
    }
    await act(async () => {
      resolveUpload(uploaded)
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(onUploadedSpy).toHaveBeenCalledTimes(1)
    expect(onUploadedSpy).toHaveBeenCalledWith(uploaded)
    expect(onChangeSpy.mock.calls.map((c) => c[0])).toEqual(['vid-2', 'vid-1'])
    expect(select.value).toBe('vid-1')
    expect([...select.options].some((o) => o.value === 'vid-uploaded-2')).toBe(true)
  })

  it('still assigns the uploaded id after an unrelated rerender when selection did not change', async () => {
    let resolveUpload!: (m: Media) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )
    useLive.setState({ conn: { client: { upload } } as never })

    const library: Media[] = [
      { id: 'vid-1', kind: 'video', name: 'first.mp4', bytes: 10, url: '/m/1' },
    ]
    const firstOnChange = vi.fn()
    const firstOnUploaded = vi.fn()
    const secondOnChange = vi.fn()
    const secondOnUploaded = vi.fn()

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <MediaPicker
          kind="video"
          hint="First hint"
          value="vid-1"
          media={library}
          onChange={firstOnChange}
          onUploaded={firstOnUploaded}
        />,
      )
    })

    const fileInput = host.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['video-bytes'], 'next.mp4', { type: 'video/mp4' })
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true })

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })

    await act(async () => {
      root!.render(
        <MediaPicker
          kind="video"
          hint="Updated hint"
          value="vid-1"
          media={library}
          onChange={secondOnChange}
          onUploaded={secondOnUploaded}
        />,
      )
    })

    const uploaded: Media = {
      id: 'vid-uploaded-3',
      kind: 'video',
      name: 'next.mp4',
      bytes: 11,
      url: '/media/vid-uploaded-3',
    }
    await act(async () => {
      resolveUpload(uploaded)
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(firstOnChange).not.toHaveBeenCalled()
    expect(firstOnUploaded).not.toHaveBeenCalled()
    expect(secondOnUploaded).toHaveBeenCalledTimes(1)
    expect(secondOnUploaded).toHaveBeenCalledWith(uploaded)
    expect(secondOnChange).toHaveBeenCalledTimes(1)
    expect(secondOnChange).toHaveBeenCalledWith('vid-uploaded-3')
  })
})

describe('MediaPicker upload limits, kind guards, and format filtering', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  function sizedFile(name: string, type: string, size: number): File {
    const f = new File(['x'], name, { type })
    Object.defineProperty(f, 'size', { value: size })
    return f
  }

  it('applies size limits from supported extensions when File.type is empty, leaving present MIME mismatches to the engine', async () => {
    const MB = 1024 * 1024
    expect(checkUpload(sizedFile('intro.mp4', '', 51 * MB))).toMatchObject({
      message: 'Videos can be up to 50 MB.',
    })
    expect(checkUpload(sizedFile('poster.png', '', 11 * MB))).toMatchObject({
      message: 'Images can be up to 10 MB.',
    })
    expect(checkUpload(sizedFile('sting.mp3', '', 6 * MB))).toMatchObject({
      message: 'Sounds can be up to 5 MB.',
    })
    expect(checkUpload(sizedFile('intro.mp4', '', 50 * MB))).toBeNull()
    expect(checkUpload(sizedFile('intro.mp4', 'text/plain', 51 * MB))).toBeNull()

    const upload = vi.fn()
    useLive.setState({ conn: { client: { upload } } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <MediaPicker
          kind="video"
          value={null}
          media={[]}
          onChange={vi.fn()}
          onUploaded={vi.fn()}
        />,
      )
    })

    const fileInput = host.querySelector('input[type="file"]') as HTMLInputElement
    const bigMp4 = sizedFile('intro.mp4', '', 51 * MB)
    Object.defineProperty(fileInput, 'files', { value: [bigMp4], configurable: true })

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })

    expect(upload).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'Videos can be up to 50 MB.',
    )
    expect(currentToasts().filter((t) => t.tone === 'error')).toHaveLength(0)
  })

  it('rejects non-image selections before upload and mismatched Media.kind after upload on Poster, while allowing valid images', async () => {
    const upload = vi.fn(async (f: Blob) => {
      const name = f instanceof File ? f.name : 'upload'
      if (name === 'poster.png') {
        return {
          id: 'img-poster-1',
          kind: 'image',
          name: 'poster.png',
          bytes: 3,
          url: '/media/img-poster-1',
        } satisfies Media
      }
      return {
        id: 'vid-disguised-1',
        kind: 'video',
        name,
        bytes: 3,
        url: '/media/vid-disguised-1',
      } satisfies Media
    })
    useLive.setState({ conn: { client: { upload } } as never })

    const onChange = vi.fn()
    const onUploaded = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <MediaPicker
          kind="imageOnly"
          label="Poster"
          accept="image/png,image/jpeg,image/gif,image/webp"
          value={null}
          media={[]}
          onChange={onChange}
          onUploaded={onUploaded}
        />,
      )
    })

    const fileInput = host.querySelector('input[type="file"]') as HTMLInputElement

    // Known video MIME and video extension with empty MIME are both rejected before upload.
    for (const bad of [
      new File(['vid'], 'clip.mp4', { type: 'video/mp4' }),
      new File(['vid'], 'clip.mp4', { type: '' }),
    ]) {
      Object.defineProperty(fileInput, 'files', { value: [bad], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    expect(upload).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('image')
    expect(currentToasts().filter((t) => t.tone === 'error')).toHaveLength(0)

    // Unknown file reaches the engine, but a returned video must not be assigned to poster.
    currentToasts().forEach((t) => dismissToast(t.id))
    const unknownFile = new File(['vid'], 'mystery.bin', { type: '' })
    Object.defineProperty(fileInput, 'files', { value: [unknownFile], configurable: true })
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(upload).toHaveBeenCalledTimes(1)
    expect(onUploaded).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'vid-disguised-1', kind: 'video' }),
    )
    expect(onChange).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('image')
    expect(currentToasts().filter((t) => t.tone === 'error')).toHaveLength(0)
    expect(currentToasts().some((t) => t.tone === 'ok')).toBe(false)

    // Valid image upload still updates library and assigns poster.
    const validImg = new File(['png'], 'poster.png', { type: 'image/png' })
    Object.defineProperty(fileInput, 'files', { value: [validImg], configurable: true })
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(upload).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('img-poster-1')
  })

  it('filters library options and upload validation to MP4 when accept restricts video to MP4', async () => {
    const upload = vi.fn(async (f: Blob) => {
      const name = f instanceof File ? f.name : 'upload'
      const resolvedName = name === 'mystery.bin' ? 'mystery.webm' : name
      return {
        id: `up-${resolvedName}`,
        kind: 'video',
        name: resolvedName,
        bytes: 3,
        url: `/media/${resolvedName}`,
      } satisfies Media
    })
    useLive.setState({ conn: { client: { upload } } as never })

    const library: Media[] = [
      { id: 'vid-webm', kind: 'video', name: 'intro.webm', bytes: 100, url: '/m/webm' },
      { id: 'vid-mp4', kind: 'video', name: 'intro.mp4', bytes: 100, url: '/m/mp4' },
    ]
    const onChange = vi.fn()
    const onUploaded = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <MediaPicker
          kind="video"
          label="Mac copy"
          accept="video/mp4,.mp4"
          value={null}
          media={library}
          onChange={onChange}
          onUploaded={onUploaded}
        />,
      )
    })

    const select = host.querySelector('select') as HTMLSelectElement
    expect([...select.options].map((o) => o.value)).toEqual(['', 'vid-mp4'])

    const fileInput = host.querySelector('input[type="file"]') as HTMLInputElement
    for (const bad of [
      new File(['webm'], 'clip.webm', { type: 'video/webm' }),
      new File(['webm'], 'clip.webm', { type: '' }),
      new File(['webm'], 'clip.webm', { type: 'video/mp4' }),
    ]) {
      Object.defineProperty(fileInput, 'files', { value: [bad], configurable: true })
      await act(async () => {
        fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
    }
    expect(upload).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()

    const unknownFile = new File(['webm'], 'mystery.bin', { type: '' })
    Object.defineProperty(fileInput, 'files', { value: [unknownFile], configurable: true })
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(upload).toHaveBeenCalledTimes(1)
    expect(onUploaded).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'up-mystery.webm', name: 'mystery.webm' }),
    )
    expect(onChange).not.toHaveBeenCalled()

    const validMp4 = new File(['mp4'], 'clip.mp4', { type: 'video/mp4' })
    Object.defineProperty(fileInput, 'files', { value: [validMp4], configurable: true })
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(upload).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenCalledWith('up-clip.mp4')
  })
})

describe('an upload that finishes later reads what the picker is now', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  const pick = async (host: HTMLElement, name: string) => {
    const input = host.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], name, { type: 'video/webm' })],
      configurable: true,
    })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  it('a field that became MP4-only while the upload ran keeps the file in the library but does not take it', async () => {
    let finish!: (m: Media) => void
    const upload = vi.fn(() => new Promise<Media>((r) => (finish = r)))
    useLive.setState({ conn: { client: { upload } } as never })
    const onChange = vi.fn()
    const onUploaded = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const render = (accept?: string) =>
      act(async () => {
        root!.render(
          <MediaPicker
            kind="video"
            label="Clip"
            {...(accept ? { accept } : {})}
            value={null}
            media={[]}
            onChange={onChange}
            onUploaded={onUploaded}
          />,
        )
      })
    await render()
    await pick(host, 'clip.webm')
    expect(upload).toHaveBeenCalledTimes(1)
    // The field is restricted to MP4 while the upload is still going.
    await render('video/mp4,.mp4')
    const webm: Media = { id: 'up-1', kind: 'video', name: 'clip.webm', bytes: 3, url: '/m/1' }
    await act(async () => finish(webm))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(onUploaded).toHaveBeenCalledWith(webm)
    expect(onChange).not.toHaveBeenCalled()
    const toasts = currentToasts()
    expect(toasts.some((t) => t.message === 'clip.webm uploaded.')).toBe(false)
    expect(toasts.some((t) => t.tone === 'error')).toBe(false)
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/MP4/)
  })

  it('callbacks from a render that was thrown away are not the ones an upload calls', async () => {
    let finish!: (m: Media) => void
    const upload = vi.fn(() => new Promise<Media>((r) => (finish = r)))
    useLive.setState({ conn: { client: { upload } } as never })
    const shown = vi.fn()
    const neverShown = vi.fn()
    const never = new Promise<void>(() => {})
    let setCb!: (f: () => void) => void
    function Blocker({ block }: { block: boolean }) {
      if (block) use(never)
      return null
    }
    function Wrap() {
      const [cb, setCbState] = useState<() => void>(() => shown)
      const [block, setBlock] = useState(false)
      setCb = (f) =>
        startTransition(() => {
          setCbState(() => f)
          setBlock(true)
        })
      return (
        <>
          <MediaPicker
            kind="video"
            value={null}
            media={[]}
            onChange={cb as (id: string | null) => void}
            onUploaded={() => {}}
          />
          <Suspense fallback={null}>
            <Blocker block={block} />
          </Suspense>
        </>
      )
    }
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root!.render(<Wrap />))
    await pick(host, 'clip.webm')
    // A new callback is rendered, but the render suspends and is thrown away (never committed).
    await act(async () => setCb(neverShown))
    await act(async () =>
      finish({ id: 'up-2', kind: 'video', name: 'clip.webm', bytes: 3, url: '/m/2' }),
    )
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(neverShown).not.toHaveBeenCalled()
    expect(shown).toHaveBeenCalledWith('up-2')
  })
})

describe('MediaPicker onFile', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    vi.restoreAllMocks()
  })

  it('hands the uploaded file and its library entry to onFile, so a caller can inspect what was sent', async () => {
    const stored: Media = { id: 'm1', kind: 'video', name: 'mac.mp4', bytes: 3, url: '' }
    useLive.setState({ conn: { client: { upload: vi.fn(async () => stored) } } as never })
    const onFile = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MediaPicker
          kind="video"
          value={null}
          media={[]}
          onChange={vi.fn()}
          onUploaded={vi.fn()}
          onFile={onFile}
        />,
      )
    })
    const input = host.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['abc'], 'mac.mp4', { type: 'video/mp4' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(onFile).toHaveBeenCalledWith(file, stored)
  })
})

describe('MediaPicker Option A drop box, upload feedback states, and real error messages', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.restoreAllMocks()
  })

  it('shows inline uploading progress bar, done banner with Dismiss, and drag-over state', async () => {
    let finish!: (m: Media) => void
    const upload = vi.fn(() => new Promise<Media>((r) => (finish = r)))
    useLive.setState({ conn: { client: { upload } } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MediaPicker
          bare
          kind="image"
          value={null}
          media={[]}
          onChange={vi.fn()}
          onUploaded={vi.fn()}
        />,
      )
    })

    const dropBox = host.querySelector<HTMLElement>('[data-media-upload]')!
    const row = dropBox.querySelector('.fc-upload-row')!
    expect(row.querySelector('select')).toBeTruthy()
    const uploadBtn = row.querySelector('button')!
    expect(uploadBtn.textContent).toContain('Upload')
    expect(uploadBtn.className).toContain('bg-btn-primary')
    expect(dropBox.querySelector('.fc-spec-note')?.textContent).toContain('10 MB')

    const dragEnter = new Event('dragenter', { bubbles: true, cancelable: true })
    Object.defineProperty(dragEnter, 'dataTransfer', {
      value: { types: ['Files'], files: [] },
    })
    await act(async () => {
      dropBox.dispatchEvent(dragEnter)
    })
    expect(dropBox.dataset.dragover).toBe('true')

    const dropFile = new File(['png-data'], 'badge.png', { type: 'image/png' })
    const dropEvt = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(dropEvt, 'dataTransfer', {
      value: { types: ['Files'], files: [dropFile] },
    })
    await act(async () => {
      dropBox.dispatchEvent(dropEvt)
    })
    expect(dropBox.dataset.dragover).toBeUndefined()
    expect(dropBox.dataset.uploadState).toBe('uploading')
    expect(dropBox.querySelector('[role="status"]')?.textContent).toContain('Uploading badge.png')
    expect(dropBox.querySelector('.fc-upload-bar')).toBeTruthy()

    await act(async () => {
      finish({
        id: 'img-1',
        kind: 'image',
        name: 'badge.png',
        bytes: 2048,
        url: '/media/img-1',
      })
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(dropBox.dataset.uploadState).toBe('done')
    expect(dropBox.querySelector('[role="status"]')?.textContent).toContain('badge.png uploaded')
    const dismiss = [...dropBox.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Dismiss',
    )!
    await act(async () => {
      dismiss.click()
    })
    expect(dropBox.dataset.uploadState).toBeUndefined()
  })

  it('displays real inline error reasons with limits, wrong file type, and engine failures', async () => {
    const upload = vi
      .fn()
      .mockRejectedValue(
        new ApiError(413, 'too_large', 'Audio must be 5 MB or less.', 'Trim the clip.'),
      )
    useLive.setState({ conn: { client: { upload } } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MediaPicker
          bare
          builtins={false}
          kind="sound"
          value={null}
          media={[]}
          onChange={vi.fn()}
          onUploaded={vi.fn()}
        />,
      )
    })

    const dropBox = host.querySelector<HTMLElement>('[data-media-upload]')!
    const input = host.querySelector('input[type="file"]') as HTMLInputElement

    // Oversized sound shows limit in inline alert
    const bigMp3 = new File(['x'], 'huge.mp3', { type: 'audio/mpeg' })
    Object.defineProperty(bigMp3, 'size', { value: 7 * 1024 * 1024 })
    Object.defineProperty(input, 'files', { value: [bigMp3], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).not.toHaveBeenCalled()
    expect(dropBox.dataset.uploadState).toBe('error')
    expect(dropBox.querySelector('[role="alert"]')?.textContent).toContain(
      'Sounds can be up to 5 MB.',
    )
    expect(dropBox.querySelector('[role="alert"]')?.textContent).toContain('7.0 MB')
    expect(dropBox.textContent).toContain('Pick another')

    // Wrong file type shows real reason and does not hit upload
    const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    Object.defineProperty(input, 'files', { value: [textFile], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).not.toHaveBeenCalled()
    expect(dropBox.querySelector('[role="alert"]')?.textContent).toContain('Sound needs a sound.')
    expect(dropBox.querySelector('[role="alert"]')?.textContent).toContain('Wrong file type (.txt)')

    // Server error surfaces inside inline error feedback too
    const unknownFile = new File(['x'], 'mystery.bin', { type: '' })
    Object.defineProperty(input, 'files', { value: [unknownFile], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(upload).toHaveBeenCalledTimes(1)
    expect(dropBox.querySelector('[role="alert"]')?.textContent).toContain(
      'Audio must be 5 MB or less.',
    )

    // A valid .mp3 labeled application/octet-stream is allowed through to upload.
    upload.mockResolvedValueOnce({
      id: 'm-mp3',
      name: 'chime.mp3',
      kind: 'sound',
      mime: 'audio/mpeg',
      bytes: 1024,
    })
    const octetMp3 = new File(['id3'], 'chime.mp3', { type: 'application/octet-stream' })
    Object.defineProperty(input, 'files', { value: [octetMp3], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
    })
    // Unknown extension labeled application/octet-stream also falls through to the engine (415).
    upload.mockRejectedValueOnce(
      new ApiError(
        415,
        'unsupported_type',
        'That file type isn’t supported.',
        'Use MP3, OGG or WAV.',
      ),
    )
    const octetBin = new File(['MZ'], 'mystery.bin', { type: 'application/octet-stream' })
    Object.defineProperty(input, 'files', { value: [octetBin], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(upload).toHaveBeenCalledTimes(3)
    expect(dropBox.querySelector('[role="alert"]')?.textContent).toContain(
      'That file type isn’t supported.',
    )
    expect(currentToasts().filter((t) => t.tone === 'error')).toHaveLength(0)
  })

  it('shows one inline error without duplicate error toast on client/server errors, and falls back to toast if unmounted', async () => {
    let rejectUnmounted!: (err: unknown) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((_resolve, reject) => {
          rejectUnmounted = reject
        }),
    )
    useLive.setState({ conn: { client: { upload } } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <MediaPicker
          bare
          builtins={false}
          kind="sound"
          value={null}
          media={[]}
          onChange={vi.fn()}
          onUploaded={vi.fn()}
        />,
      )
    })

    const input = host.querySelector('input[type="file"]') as HTMLInputElement
    const unknownFile = new File(['x'], 'mystery.bin', { type: '' })
    Object.defineProperty(input, 'files', { value: [unknownFile], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(upload).toHaveBeenCalledTimes(1)

    // Unmount with cancelOnUnmount=false before the server rejects: falls back to a toast once.
    await act(async () => root!.unmount())
    root = null
    await act(async () => {
      rejectUnmounted(
        new ApiError(
          415,
          'unsupported_type',
          'That file type isn’t supported.',
          'Use MP3, OGG or WAV.',
        ),
      )
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    const errToasts = currentToasts().filter((t) => t.tone === 'error')
    expect(errToasts).toHaveLength(1)
    expect(errToasts[0]?.message).toBe('That file type isn’t supported.')
  })
})

describe('MediaPicker review fixes (Findings 1, 9, 15)', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    currentToasts().forEach((t) => dismissToast(t.id))
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function sizedFile(name: string, type: string, size: number): File {
    const f = new File(['x'], name, { type })
    Object.defineProperty(f, 'size', { value: size })
    return f
  }

  it('Finding 1: clears done/error feedback when controlled value changes externally', async () => {
    const upload = vi.fn(async () => ({
      id: 'img-up-1',
      kind: 'image' as const,
      name: 'badge.png',
      bytes: 2048,
      url: '/media/img-up-1',
    }))
    useLive.setState({ conn: { client: { upload } } as never })
    const media: Media[] = [
      { id: 'img-up-1', kind: 'image', name: 'badge.png', bytes: 2048, url: '/media/img-up-1' },
    ]

    let setExternalValue!: (v: string | null) => void
    function Harness() {
      const [val, setVal] = useState<string | null>(null)
      setExternalValue = setVal
      return (
        <MediaPicker
          bare
          kind="image"
          value={val}
          media={media}
          onChange={setVal}
          onUploaded={vi.fn()}
        />
      )
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(<Harness />)
    })

    const dropBox = host.querySelector<HTMLElement>('[data-media-upload]')!
    const input = host.querySelector('input[type="file"]') as HTMLInputElement
    const good = new File(['png'], 'badge.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [good], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })

    // Done banner stays visible immediately after the upload sets value to img-up-1.
    expect(dropBox.dataset.uploadState).toBe('done')

    // An external reset/undo changing value back to null clears the done banner.
    await act(async () => {
      setExternalValue(null)
    })
    expect(dropBox.dataset.uploadState).toBeUndefined()

    // Same for an inline error followed by an external value change.
    const bad = new File(['txt'], 'notes.txt', { type: 'text/plain' })
    Object.defineProperty(input, 'files', { value: [bad], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(dropBox.dataset.uploadState).toBe('error')

    await act(async () => {
      setExternalValue('img-up-1')
    })
    expect(dropBox.dataset.uploadState).toBeUndefined()
  })

  it('Finding 9: enforces extension size limit on application/octet-stream, rounds oversized MB up, checks wrong type before size, and guards double drop synchronously', async () => {
    const MB = 1024 * 1024
    expect(checkUpload(sizedFile('sting.mp3', 'application/octet-stream', 6 * MB))).toMatchObject({
      message: 'Sounds can be up to 5 MB.',
    })
    expect(checkUpload(sizedFile('huge.png', 'image/png', 10 * MB + 1024))).toMatchObject({
      message: 'Images can be up to 10 MB.',
      hint: expect.stringContaining('10.1 MB'),
    })

    let resolveUpload!: (m: Media) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )
    useLive.setState({ conn: { client: { upload } } as never })

    const onChange = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MediaPicker
          bare
          builtins={false}
          kind="sound"
          value={null}
          media={[]}
          onChange={onChange}
          onUploaded={vi.fn()}
        />,
      )
    })

    const dropBox = host.querySelector<HTMLElement>('[data-media-upload]')!

    // Oversized wrong-kind file (12 MB PNG dropped onto Sound) reports wrong type, not image size limit.
    const bigPng = sizedFile('photo.png', 'image/png', 12 * MB)
    const wrongDrop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(wrongDrop, 'dataTransfer', {
      value: { types: ['Files'], files: [bigPng] },
    })
    await act(async () => {
      dropBox.dispatchEvent(wrongDrop)
    })
    expect(upload).not.toHaveBeenCalled()
    expect(dropBox.querySelector('[role="alert"]')?.textContent).toContain('Sound needs a sound.')
    expect(dropBox.querySelector('[role="alert"]')?.textContent).toContain('Wrong file type (.png)')

    // Two synchronous drops before re-render: only the first runs, progress stays active, and onChange fires.
    const mp3One = sizedFile('first.mp3', 'audio/mpeg', 1024)
    const mp3Two = sizedFile('second.mp3', 'audio/mpeg', 1024)
    const drop1 = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop1, 'dataTransfer', {
      value: { types: ['Files'], files: [mp3One] },
    })
    const drop2 = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop2, 'dataTransfer', {
      value: { types: ['Files'], files: [mp3Two] },
    })
    await act(async () => {
      dropBox.dispatchEvent(drop1)
      dropBox.dispatchEvent(drop2)
    })
    expect(upload).toHaveBeenCalledTimes(1)
    expect(dropBox.dataset.uploadState).toBe('uploading')

    await act(async () => {
      resolveUpload({
        id: 'snd-1',
        kind: 'sound',
        name: 'first.mp3',
        bytes: 1024,
        url: '/media/snd-1',
      })
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(dropBox.dataset.uploadState).toBe('done')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('snd-1')
  })

  it('Finding 15: keeps role="status" static while synthetic upload progress percentage ticks', async () => {
    vi.useFakeTimers()
    let resolveUpload!: (m: Media) => void
    const upload = vi.fn(
      () =>
        new Promise<Media>((resolve) => {
          resolveUpload = resolve
        }),
    )
    useLive.setState({ conn: { client: { upload } } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => {
      root!.render(
        <MediaPicker
          bare
          kind="image"
          value={null}
          media={[]}
          onChange={vi.fn()}
          onUploaded={vi.fn()}
        />,
      )
    })

    const input = host.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['png'], 'badge.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })

    const status = host.querySelector('[role="status"]')!
    expect(status).toBeTruthy()
    const initialText = status.textContent
    expect(initialText).toContain('Uploading badge.png')
    expect(initialText).not.toMatch(/%/)

    await act(async () => {
      vi.advanceTimersByTime(360)
    })
    expect(host.querySelector('[role="status"]')?.textContent).toBe(initialText)

    await act(async () => {
      resolveUpload({
        id: 'img-tick-1',
        kind: 'image',
        name: 'badge.png',
        bytes: 512,
        url: '/media/img-tick-1',
      })
      await Promise.resolve()
      await Promise.resolve()
    })
  })

  it('keeps a selected custom sound visible when missing from library with builtins={false}, while preserving builtin options when builtins={true}', async () => {
    useLive.setState({ conn: { client: { upload: vi.fn() } } as never })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    await act(async () => {
      root!.render(
        <MediaPicker
          bare
          builtins={false}
          kind="sound"
          emptyLabel="A built-in sound"
          value="snd-1"
          media={[]}
          onChange={vi.fn()}
          onUploaded={vi.fn()}
        />,
      )
    })

    const select = host.querySelector('select') as HTMLSelectElement
    expect([...select.options].map((o) => o.value)).toEqual(['', 'snd-1'])
    expect(select.value).toBe('snd-1')

    await act(async () => {
      root!.render(
        <MediaPicker
          bare
          builtins={false}
          kind="sound"
          emptyLabel="A built-in sound"
          value="asset:chime.mp3"
          media={[]}
          onChange={vi.fn()}
          onUploaded={vi.fn()}
        />,
      )
    })
    expect(select.value).toBe('asset:chime.mp3')
    expect([...select.options].find((o) => o.value === 'asset:chime.mp3')?.textContent).toBe(
      'Built-in file',
    )

    await act(async () => {
      root!.render(
        <MediaPicker
          kind="sound"
          value="builtin:glint"
          media={[]}
          onChange={vi.fn()}
          onUploaded={vi.fn()}
        />,
      )
    })
    const builtinSelect = host.querySelector('select') as HTMLSelectElement
    expect(builtinSelect.value).toBe('builtin:glint')
    expect([...builtinSelect.options].filter((o) => o.value === 'builtin:glint')).toHaveLength(1)
    expect(builtinSelect.querySelectorAll('optgroup').length).toBeGreaterThan(0)
  })
})
