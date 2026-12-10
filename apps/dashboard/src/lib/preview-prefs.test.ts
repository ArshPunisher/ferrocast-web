import { afterEach, describe, expect, it, vi } from 'vitest'
import { CANVAS_BACKDROP_STORAGE_KEY } from '../components/stage/backdrop'
import {
  DEFAULT_PREVIEW_SCENE,
  normalizePreviewScene,
  readPreviewMode,
  readPreviewScene,
  savePreviewMode,
  savePreviewScene,
} from './preview-prefs'
import { readBackdropColour, saveBackdropColour } from './backdrop-colour'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('the editor preview’s remembered choices', () => {
  it('defaults to Bright snow mountain backdrop in Live mode until changed', () => {
    expect(DEFAULT_PREVIEW_SCENE).toBe('bright')
    expect(readPreviewScene()).toBe('bright')
    expect(readBackdropColour('#ffffff')).toBe('#ffffff')
    expect(readPreviewMode()).toBe('live')
  })

  it('persists mountain and checker picks in CANVAS_BACKDROP_STORAGE_KEY shared with the scene editor', () => {
    savePreviewScene('dark')
    expect(localStorage.getItem(CANVAS_BACKDROP_STORAGE_KEY)).toBe('dark')
    expect(localStorage.getItem('fc.previewScene')).toBeNull()
    expect(readPreviewScene()).toBe('dark')

    // Picks written by the scene editor are picked up by the alert editor.
    localStorage.setItem(CANVAS_BACKDROP_STORAGE_KEY, 'mixed')
    expect(readPreviewScene()).toBe('mixed')

    savePreviewScene('checker')
    expect(localStorage.getItem(CANVAS_BACKDROP_STORAGE_KEY)).toBe('checker')
    expect(readPreviewScene()).toBe('checker')
  })

  it('remembers flat colour checks alongside mode without overwriting the scene backdrop key', () => {
    savePreviewScene('dark')
    savePreviewScene('colour')
    saveBackdropColour('#00b140')
    savePreviewMode('once')
    expect(readPreviewScene()).toBe('colour')
    expect(localStorage.getItem(CANVAS_BACKDROP_STORAGE_KEY)).toBe('dark')
    expect(readBackdropColour('#ffffff')).toBe('#00b140')
    expect(readPreviewMode()).toBe('once')

    // Switching back to a mountain backdrop clears the colour override and updates the shared key.
    savePreviewScene('bright')
    expect(readPreviewScene()).toBe('bright')
    expect(localStorage.getItem(CANVAS_BACKDROP_STORAGE_KEY)).toBe('bright')
    expect(localStorage.getItem('fc.previewScene')).toBeNull()
  })

  it('normalizes legacy values and ignores invalid storage values', () => {
    expect(normalizePreviewScene('game')).toBe('mixed')
    expect(normalizePreviewScene('light')).toBe('bright')

    localStorage.setItem('fc.previewScene', 'plaid')
    localStorage.setItem(CANVAS_BACKDROP_STORAGE_KEY, 'plaid')
    localStorage.setItem('fc.previewMode', 'sometimes')
    expect(readPreviewScene()).toBe('bright')
    expect(readPreviewMode()).toBe('live')

    localStorage.clear()
    localStorage.setItem('fc.previewScene', 'game')
    expect(readPreviewScene()).toBe('mixed')
  })

  it('handles storage exceptions gracefully', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(readPreviewScene()).toBe('bright')
    expect(() => savePreviewScene('dark')).not.toThrow()
  })
})
