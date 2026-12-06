// The preview's sound switch: on unless the streamer muted it, and remembered. The classic
// editor's started muted every time, so a freshly picked sound played nothing (item 39).
import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { usePreviewSound } from './preview-sound'

type Hook = { on: boolean; set: (f: (v: boolean) => boolean) => void }

async function mount(): Promise<Hook> {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const out = { on: false, set: () => undefined } as Hook
  function Probe() {
    const [on, set] = usePreviewSound()
    out.on = on
    out.set = set
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Probe />))
  return out
}

afterEach(() => localStorage.clear())

describe('usePreviewSound', () => {
  it('starts on', async () => {
    expect((await mount()).on).toBe(true)
  })
  it('starts off after the streamer muted it, and remembers a change', async () => {
    localStorage.setItem('fc.previewSound', '0')
    const a = await mount()
    expect(a.on).toBe(false)
    await act(async () => a.set((v) => !v))
    expect(a.on).toBe(true)
    expect(localStorage.getItem('fc.previewSound')).toBe('1')
    expect((await mount()).on).toBe(true)
  })
  it('works when storage is blocked', async () => {
    const real = Storage.prototype.getItem
    Storage.prototype.getItem = () => {
      throw new Error('blocked')
    }
    try {
      expect((await mount()).on).toBe(true)
    } finally {
      Storage.prototype.getItem = real
    }
  })
})
