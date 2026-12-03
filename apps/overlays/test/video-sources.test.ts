import { describe, expect, it } from 'vitest'
import {
  MAC_COPY_TYPE,
  videoSources,
  webmAlphaMissing,
  type VideoEnv,
} from '../src/widgets/video-sources'

const PRIMARY = 'media/01hx2k3m4n5p6q7r8s9t0webm1'
const MAC = 'media/01hx2k3m4n5p6q7r8s9t0mp4a1'

const env = (userAgent: string, supported: string[]): VideoEnv => ({
  userAgent,
  canPlayType: (t) => (supported.some((s) => t.includes(s)) ? 'maybe' : ''),
})

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
const OBS_CEF =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0'
const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
const WKWEBVIEW =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const IOS_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1'

describe('which video file plays first', () => {
  it('marks the Mac copy as HEVC, so a browser that cannot play it moves on', () => {
    expect(MAC_COPY_TYPE).toBe('video/mp4; codecs="hvc1"')
  })

  for (const [name, ua, hevc] of [
    ['Chrome', CHROME, true],
    ['Chrome without HEVC', CHROME, false],
    ['OBS (CEF on Linux)', OBS_CEF, false],
    ['Firefox', FIREFOX, false],
  ] as const) {
    it(`${name}: the see-through WebM plays, the Mac copy only waits behind it`, () => {
      const out = videoSources(PRIMARY, MAC, env(ua, hevc ? ['vp9', 'hvc1'] : ['vp9']))
      expect(out.map((s) => s.url)).toEqual([PRIMARY, MAC])
      expect(out[0]?.type).toBeUndefined()
      expect(out[1]?.type).toBe(MAC_COPY_TYPE)
    })
  }

  for (const [name, ua] of [
    ['Safari', SAFARI],
    ['the Mac app (WKWebView)', WKWEBVIEW],
    ['Chrome on an iPhone', IOS_CHROME],
  ] as const) {
    it(`${name}: no see-through WebM here, so the Mac copy goes first`, () => {
      expect(webmAlphaMissing(ua)).toBe(true)
      const out = videoSources(PRIMARY, MAC, env(ua, ['vp9', 'hvc1']))
      expect(out.map((s) => s.url)).toEqual([MAC, PRIMARY])
      expect(out[0]?.type).toBe(MAC_COPY_TYPE)
    })
  }

  it('a browser that cannot play VP9 at all starts with the Mac copy', () => {
    const out = videoSources(PRIMARY, MAC, env(FIREFOX, ['hvc1']))
    expect(out.map((s) => s.url)).toEqual([MAC, PRIMARY])
  })

  it('only the WebM: just that, with no type guess', () => {
    const out = videoSources(PRIMARY, null, env(CHROME, ['vp9']))
    expect(out).toEqual([{ url: PRIMARY }])
  })

  it('only a Mac copy: it is not labelled HEVC (it may be any MP4), so every browser may try it', () => {
    const out = videoSources(null, MAC, env(CHROME, ['vp9']))
    expect(out).toEqual([{ url: MAC }])
  })

  it('nothing: nothing', () => {
    expect(videoSources(null, null, env(CHROME, ['vp9']))).toEqual([])
  })

  it('Chrome and Edge are not mistaken for Safari', () => {
    expect(webmAlphaMissing(CHROME)).toBe(false)
    expect(webmAlphaMissing(OBS_CEF)).toBe(false)
    expect(webmAlphaMissing(FIREFOX)).toBe(false)
    expect(
      webmAlphaMissing('Mozilla/5.0 AppleWebKit/537.36 Chrome/130 Safari/537.36 Edg/130'),
    ).toBe(false)
  })
})
