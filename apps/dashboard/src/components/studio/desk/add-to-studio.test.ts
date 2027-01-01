import { describe, expect, it, vi } from 'vitest'
import type { Overlay } from '@ferrocast/api'
import { addOverlayToStudio } from './add-to-studio'

const OVERLAY: Overlay = {
  id: 'ov-alerts',
  name: 'Alerts',
  url: 'http://127.0.0.1:4190/overlay/ov-alerts',
  width: 1920,
  height: 1080,
  widgets: [],
  updated_at: 1,
  design: null,
}

describe('addOverlayToStudio', () => {
  it('enables reroute_audio and me_and_stream monitoring when adding an overlay', async () => {
    const api = {
      kinds: vi.fn(async () => ({ inputs: [{ id: 'ferrocast_web' }] })),
      sources: vi.fn(async () => []),
      scenes: vi.fn(async () => ({ current: 'Main', scenes: [{ name: 'Main' }] })),
      addSource: vi.fn(async () => ({ item: { id: 1 } })),
      setAudio: vi.fn(async () => undefined),
    }

    const name = await addOverlayToStudio(api as never, OVERLAY, 'Main')

    expect(name).toBe('Alerts')
    expect(api.addSource).toHaveBeenCalledWith(
      'Main',
      {
        kind: 'ferrocast_web',
        name: 'Alerts',
        settings: {
          url: OVERLAY.url,
          width: 1920,
          height: 1080,
          reroute_audio: true,
        },
      },
      true,
    )
    expect(api.setAudio).toHaveBeenCalledWith('Alerts', { monitor: 'me_and_stream' })
  })

  it('rejects cleanly when the engine exposes no browser source kind', async () => {
    const api = {
      kinds: vi.fn(async () => ({ inputs: [{ id: 'image_source' }] })),
      sources: vi.fn(async () => []),
      scenes: vi.fn(async () => ({ current: 'Main', scenes: [{ name: 'Main' }] })),
      addSource: vi.fn(async () => ({ item: { id: 1 } })),
      setAudio: vi.fn(async () => undefined),
    }

    await expect(addOverlayToStudio(api as never, OVERLAY, 'Main')).rejects.toThrow(
      'This computer has no Browser source.',
    )
    expect(api.addSource).not.toHaveBeenCalled()
  })
})
