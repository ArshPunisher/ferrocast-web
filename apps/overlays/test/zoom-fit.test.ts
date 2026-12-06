import { afterEach, describe, expect, it, vi } from 'vitest'
import { createOverlay, prefersZoomFit } from '../src/runtime'
import { snapshot } from './helpers'

const WEBKIT_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
const CHROME_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

describe('prefersZoomFit', () => {
  it('is on for desktop WebKit that supports zoom: Linux and macOS', () => {
    expect(prefersZoomFit(WEBKIT_LINUX, true)).toBe(true)
    expect(prefersZoomFit(MAC_SAFARI, true)).toBe(true)
  })
  it('is off without zoom support', () => {
    expect(prefersZoomFit(WEBKIT_LINUX, false)).toBe(false)
  })
  it('stays on the exact transform for Chromium, phones and tablets', () => {
    expect(prefersZoomFit(CHROME_LINUX, true)).toBe(false)
    expect(prefersZoomFit(ANDROID_CHROME, true)).toBe(false)
    expect(prefersZoomFit(IPHONE_SAFARI, true)).toBe(false)
  })
})

describe('a dashboard preview (fit: contain) is placed the same way by either path', () => {
  const stubBrowser = (ua: string, zoom: boolean) => {
    vi.stubGlobal('navigator', { userAgent: ua })
    vi.stubGlobal('CSS', { supports: (p: string) => zoom && p === 'zoom' })
  }
  const drawn = (exact = false) => {
    const root = document.createElement('div')
    // A 600 x 270 box holding a 1920 x 1080 canvas: 0.25 across, so 480 x 270, centred 60 in.
    root.getBoundingClientRect = () => ({ width: 600, height: 270 }) as DOMRect
    document.body.replaceChildren(root)
    const rt = createOverlay(root, { audio: false, fit: 'contain', ...(exact ? { exact } : {}) })
    rt.apply(snapshot())
    const canvas = root.querySelector<HTMLElement>('.fc-ov-canvas')!
    return { rt, canvas }
  }
  afterEach(() => vi.unstubAllGlobals())

  it('desktop WebKit: laid out at its final size with zoom, offsets in unscaled pixels', () => {
    stubBrowser(WEBKIT_LINUX, true)
    const { rt, canvas } = drawn()
    expect(canvas.style.getPropertyValue('zoom')).toBe('0.25')
    expect(canvas.style.transform).toBe('none')
    // 60 px in from the left on screen is 240 px of the zoomed element's own pixels.
    expect(canvas.style.left).toBe('240px')
    expect(canvas.style.top).toBe('0px')
    rt.destroy()
  })

  it('desktop WebKit with exact: the real-size scene scaled by transform, never zoom', () => {
    stubBrowser(WEBKIT_LINUX, true)
    const { rt, canvas } = drawn(true)
    expect(canvas.style.getPropertyValue('zoom')).toBe('')
    expect(canvas.style.transform).toBe('scale(0.25)')
    expect(canvas.style.left).toBe('60px')
    rt.destroy()
  })

  it('Chromium and phones: the exact transform, no zoom', () => {
    stubBrowser(CHROME_LINUX, true)
    const { rt, canvas } = drawn()
    expect(canvas.style.getPropertyValue('zoom')).toBe('')
    expect(canvas.style.transform).toBe('scale(0.25)')
    expect(canvas.style.left).toBe('60px')
    expect(canvas.style.top).toBe('0px')
    rt.destroy()
  })
})
