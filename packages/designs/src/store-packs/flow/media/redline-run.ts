// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const redlineRunMedia = {
  loop: {
    webm: {
      sha256: 'a9c73db795f3e308c6b700b81c716fb3c463677b72a2e9326b8769b312291edc',
      mime: 'video/webm',
      bytes: 2251763,
      file: 'redline-run/a9c73db795f3e308c6b700b81c716fb3c463677b72a2e9326b8769b312291edc.webm',
    },
    poster: {
      sha256: 'ae3804cb95cb67d36e040bd8e4074aec84edaaca2288a79ef21a793ebc794445',
      mime: 'image/jpeg',
      bytes: 125908,
      file: 'redline-run/ae3804cb95cb67d36e040bd8e4074aec84edaaca2288a79ef21a793ebc794445.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'db77d957fc4fcd235f5979a9939b9107016682b36ef84fa13b5f1eadcb944b96',
        mime: 'video/webm',
        bytes: 1821268,
        file: 'redline-run/db77d957fc4fcd235f5979a9939b9107016682b36ef84fa13b5f1eadcb944b96.webm',
      },
      poster: {
        sha256: 'd55cfeef1632b434db9579f57df8617898e81ae234d5592d1ddd809cdc2f7e2d',
        mime: 'image/jpeg',
        bytes: 87461,
        file: 'redline-run/d55cfeef1632b434db9579f57df8617898e81ae234d5592d1ddd809cdc2f7e2d.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '2e4a9856a851ba9a5ac1a15e3fe32d81aa6dab7c04dbf309a5201d03dd43112f',
      mime: 'video/webm',
      bytes: 2807101,
      file: 'redline-run/2e4a9856a851ba9a5ac1a15e3fe32d81aa6dab7c04dbf309a5201d03dd43112f.webm',
    },
    mac: {
      sha256: 'e01d76f712713b05d3e790a07cc8f82e470148555ba84cdaaf6b20a5aa5b178d',
      mime: 'video/mp4',
      bytes: 4498995,
      file: 'redline-run/e01d76f712713b05d3e790a07cc8f82e470148555ba84cdaaf6b20a5aa5b178d.mp4',
    },
  },
} as const satisfies {
  loop?: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<
    Record<
      'starting_soon' | 'brb' | 'ending' | 'just_chatting',
      { webm: MediaFile; poster: MediaFile }
    >
  >
  alert?: { webm: MediaFile; mac: MediaFile }
}
