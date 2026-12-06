import { afterEach, describe, expect, it } from 'vitest'
import {
  readPreviewMode,
  readPreviewScene,
  savePreviewMode,
  savePreviewScene,
} from './preview-prefs'
import { readBackdropColour, saveBackdropColour } from './backdrop-colour'

afterEach(() => localStorage.clear())

describe('the editor preview’s remembered choices', () => {
  it('start on a white colour backdrop in Live (the owner’s mock-up), until changed', () => {
    expect(readPreviewScene()).toBe('colour')
    expect(readBackdropColour('#ffffff')).toBe('#ffffff')
    expect(readPreviewMode()).toBe('live')
  })
  it('remember the backdrop, its colour and the mode', () => {
    savePreviewScene('game')
    saveBackdropColour('#00b140')
    savePreviewMode('once')
    expect(readPreviewScene()).toBe('game')
    expect(readBackdropColour('#ffffff')).toBe('#00b140')
    expect(readPreviewMode()).toBe('once')
  })
  it('ignore a stored value that is not one of the choices', () => {
    localStorage.setItem('fc.previewScene', 'plaid')
    localStorage.setItem('fc.previewMode', 'sometimes')
    expect(readPreviewScene()).toBe('colour')
    expect(readPreviewMode()).toBe('live')
  })
})
