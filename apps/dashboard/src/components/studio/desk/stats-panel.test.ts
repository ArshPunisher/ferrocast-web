import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EngineStats } from '@ferrocast/api'
import { useLive } from '../../../lib/store'
import { StatsDialog, droppedText, encoderName, fixedItselfText, share } from './stats-panel'

describe('the Stats panel', () => {
  it('names the encoder as people know it', () => {
    expect(encoderName('h264_nvenc')).toBe('NVIDIA graphics card')
    expect(encoderName('h264_qsv')).toBe('Intel graphics')
    expect(encoderName('libx264')).toBe('Software (x264)')
    expect(encoderName('VideoToolbox')).toBe('Mac hardware')
    expect(encoderName('h264_something_new')).toBe('h264_something_new')
  })

  it('says shares and drops in numbers people read', () => {
    expect(share(0, 0)).toBeTruthy()
    expect(droppedText(0, 100)).toBeTruthy()
  })

  it('says which devices it reconnected, not "stuck sources"', () => {
    expect(
      fixedItselfText(
        4,
        [
          { name: 'Maonocaster G1 Neo', count: 2 },
          { name: 'iPhone camera', count: 1 },
        ],
        0,
      ),
    ).toBe('Reconnected 2 devices: Maonocaster G1 Neo ×2, iPhone camera.')
    expect(fixedItselfText(1, [{ name: 'Mic', count: 1 }], 2)).toBe(
      'Reconnected 1 device: Mic. Caught 2 faults.',
    )
    expect(fixedItselfText(0, undefined, 1)).toBe('Caught 1 fault.')
    // An older app sends no names.
    expect(fixedItselfText(3, undefined, 0)).toBe('Reconnected a device 3 times.')
    expect(fixedItselfText(1, [], 0)).toBe('Reconnected a device 1 time.')
  })
})

function baseStats(over: Partial<EngineStats> = {}): EngineStats {
  return {
    // Avoid trailing "0 MB" on the Memory card so substring checks target disk_free_mb alone.
    engine: { cpu: 2.1, fps: 60, frame_ms: 4, lagged: 0, frames: 600, memory_mb: 341 },
    canvas: { width: 1920, height: 1080, fps: 60 },
    stream: null,
    record: null,
    ...over,
  }
}

describe('StatsDialog free disk space', () => {
  let root: Root | null = null

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    useLive.setState({ conn: null })
    vi.restoreAllMocks()
  })

  function mountStats() {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '')
    }
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open')
    }
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    })) as typeof window.matchMedia
    useLive.setState({
      conn: { client: { request: vi.fn().mockResolvedValue([]) } } as never,
    })
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const render = async (next: EngineStats) => {
      await act(async () => {
        root!.render(
          createElement(StatsDialog, {
            open: true,
            onClose: vi.fn(),
            reading: {
              stats: next,
              kbps: 0,
              since: null,
              at: 0,
              history: {
                cpu: [next.engine.cpu],
                frameMs: [next.engine.frame_ms],
              },
            },
          }),
        )
      })
    }
    return { host, render }
  }

  it('hides free disk space and lasts-for text when disk_free_mb is missing', async () => {
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const { host, render } = mountStats()
    const recording = {
      active: true,
      paused: false,
      bytes: 0,
      frames: 0,
      file: '/tmp/out.mp4',
      seconds: 0,
      error: null,
    }

    await render(baseStats({ record: recording }))
    now = 2000
    await render(baseStats({ record: { ...recording, bytes: 750_000, frames: 60, seconds: 1 } }))

    expect(host.textContent).not.toContain('0 MB')
    expect(host.textContent).not.toContain('free')
    expect(host.textContent).not.toContain('recording fits')
    expect(
      Array.from(host.querySelectorAll('.text-danger')).some((el) =>
        /MB|GB/.test(el.textContent ?? ''),
      ),
    ).toBe(false)
  })

  it('shows free disk space when disk_free_mb is present and treats 0 as real', async () => {
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const { host, render } = mountStats()
    const recording = {
      active: true,
      paused: false,
      bytes: 0,
      frames: 0,
      file: '/tmp/out.mp4',
      seconds: 0,
      error: null,
    }

    await render(baseStats({ disk_free_mb: 142_000, record: recording }))
    now = 2000
    await render(
      baseStats({
        disk_free_mb: 142_000,
        record: { ...recording, bytes: 750_000, frames: 60, seconds: 1 },
      }),
    )

    expect(host.textContent).toContain('138.7 GB')
    expect(host.textContent).toContain('free: recording fits about 55 h 8 min more')
    expect(
      Array.from(host.querySelectorAll('.text-danger')).some((el) =>
        /MB|GB/.test(el.textContent ?? ''),
      ),
    ).toBe(false)

    now = 3000
    await render(
      baseStats({
        disk_free_mb: 0,
        record: { ...recording, bytes: 1_500_000, frames: 120, seconds: 2 },
      }),
    )

    expect(host.textContent).toContain('0 MB')
    expect(host.textContent).toContain('free: recording fits about 0 min more')
    expect(
      Array.from(host.querySelectorAll('.text-danger')).some((el) => el.textContent === '0 MB'),
    ).toBe(true)

    now = 4000
    await render(
      baseStats({
        disk_free_mb: null as unknown as number,
        record: { ...recording, bytes: 2_250_000, frames: 180, seconds: 3 },
      }),
    )

    expect(host.textContent).not.toContain('0 MB')
    expect(host.textContent).not.toContain('free')
    expect(host.textContent).not.toContain('recording fits')
    expect(
      Array.from(host.querySelectorAll('.text-danger')).some((el) =>
        /MB|GB/.test(el.textContent ?? ''),
      ),
    ).toBe(false)
  })
})
