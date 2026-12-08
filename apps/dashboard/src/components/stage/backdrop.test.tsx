import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CANVAS_BACKDROP_STORAGE_KEY,
  CANVAS_BACKDROPS,
  CanvasBackdropLayer,
  DEFAULT_CANVAS_BACKDROP,
  isCanvasBackdropId,
  readStoredBackdrop,
  writeStoredBackdrop,
} from './backdrop'

let root: Root | null = null

describe('CanvasBackdropLayer and localStorage persistence', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    window.localStorage.clear()
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    window.localStorage.clear()
    vi.restoreAllMocks()
  })

  it('defaults to Mixed arena, validates known ids, and ignores invalid storage values', () => {
    expect(DEFAULT_CANVAS_BACKDROP).toBe('mixed')
    expect(CANVAS_BACKDROPS.map((b) => b.label)).toEqual([
      'Mixed arena',
      'Bright snow',
      'Dark night',
      'Checker',
    ])
    expect(readStoredBackdrop()).toBe('mixed')

    window.localStorage.setItem(CANVAS_BACKDROP_STORAGE_KEY, 'unknown-backdrop')
    expect(readStoredBackdrop()).toBe('mixed')
    expect(isCanvasBackdropId('bright')).toBe(true)
    expect(isCanvasBackdropId('unknown')).toBe(false)

    writeStoredBackdrop('dark')
    expect(readStoredBackdrop()).toBe('dark')
    expect(window.localStorage.getItem(CANVAS_BACKDROP_STORAGE_KEY)).toBe('dark')
  })

  it('handles storage read/write exceptions gracefully without throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded')
    })
    expect(readStoredBackdrop()).toBe('mixed')
    expect(() => writeStoredBackdrop('bright')).not.toThrow()
  })

  it('renders pure CSS and inline SVG for mountain backdrops with zero external images', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)

    for (const id of ['mixed', 'bright', 'dark'] as const) {
      await act(async () => root!.render(<CanvasBackdropLayer backdrop={id} showGrid={true} />))
      const layer = host.querySelector(`[data-backdrop-layer="${id}"]`)
      expect(layer).toBeTruthy()
      expect(layer?.querySelector('svg')).toBeTruthy()
      expect(layer?.querySelectorAll('img')).toHaveLength(0)
      expect(layer?.querySelector('[data-backdrop-grid="true"]')).toBeTruthy()
      expect(layer?.innerHTML).not.toMatch(/https?:\/\//)
    }

    await act(async () => root!.render(<CanvasBackdropLayer backdrop="checker" showGrid={true} />))
    const checker = host.querySelector<HTMLElement>('[data-backdrop-layer="checker"]')
    expect(checker).toBeTruthy()
    expect(checker?.style.backgroundImage).toContain('repeating-conic-gradient')
    expect(checker?.querySelector('svg')).toBeNull()
  })
})
