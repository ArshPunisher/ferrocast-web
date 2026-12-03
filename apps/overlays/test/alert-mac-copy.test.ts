// An alert video with a Mac copy plays like a video layer does: a WebM and an HEVC MP4 with
// alpha, the right one first for the browser (Safari and the Mac app's webview drop WebM alpha).

import { afterEach, describe, expect, it } from 'vitest'
import { baseLook, newAlertDesign, previewAlert, type RenderedAlert } from '@ferrocast/api'
import { buildDesignAlert } from '../src/design/alert'

const realUa = Object.getOwnPropertyDescriptor(Navigator.prototype, 'userAgent')
const setUa = (ua: string) =>
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true })
afterEach(() => {
  Reflect.deleteProperty(navigator, 'userAgent')
  if (realUa) Object.defineProperty(Navigator.prototype, 'userAgent', realUa)
  document.body.replaceChildren()
})

function videoAlert(alt: string | null): RenderedAlert {
  const look = baseLook()
  look.media = { kind: 'video', ref: 'webm1', ...(alt ? { alt_ref: alt } : {}) }
  const d = newAlertDesign('Mine', look)
  const a = previewAlert(d, 'tip', { id: 'm1' })
  if (!a) throw new Error('no preview')
  return a
}

function sources(a: RenderedAlert): { url: string; type: string }[] {
  const d = buildDesignAlert(a, {
    lowMotion: true,
    mediaUrl: (id) => `/media/${id}`,
  })
  document.body.appendChild(d.host)
  const v = d.host.shadowRoot!.querySelector('.fa-media video')
  if (!v) throw new Error('no video drawn')
  const own = v.getAttribute('src')
  const list = [...v.querySelectorAll('source')].map((s) => ({
    url: s.getAttribute('src') ?? '',
    type: s.getAttribute('type') ?? '',
  }))
  return own ? [{ url: own, type: '' }, ...list] : list
}

describe('an alert video with a Mac copy', () => {
  it('shows the event art when every file fails, and keeps the video while one still can play', () => {
    const d = buildDesignAlert(videoAlert('mp41'), {
      lowMotion: true,
      mediaUrl: (id) => `/media/${id}`,
    })
    document.body.appendChild(d.host)
    const media = d.host.shadowRoot!.querySelector('.fa-media')!
    const [first, second] = [...media.querySelectorAll('source')]
    first!.dispatchEvent(new Event('error'))
    expect(media.querySelector('video')).not.toBeNull()
    second!.dispatchEvent(new Event('error'))
    expect(media.querySelector('video')).toBeNull()
    expect(media.querySelector('.fa-emblem')).not.toBeNull()
  })

  it('offers both files, the Mac copy labelled HEVC so other browsers skip it', () => {
    setUa('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36')
    const s = sources(videoAlert('mp41'))
    expect(s.map((x) => x.url).sort()).toEqual(['/media/mp41', '/media/webm1'])
    expect(s.find((x) => x.url === '/media/mp41')?.type).toContain('hvc1')
  })

  it('puts the Mac copy first in Safari and the Mac app (WebKit)', () => {
    setUa(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    )
    expect(sources(videoAlert('mp41'))[0]?.url).toBe('/media/mp41')
  })

  it('without a Mac copy plays the one file as before', () => {
    const s = sources(videoAlert(null))
    expect(s.map((x) => x.url)).toEqual(['/media/webm1'])
  })
})
