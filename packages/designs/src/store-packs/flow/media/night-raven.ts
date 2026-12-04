// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const nightRavenMedia = {
  loop: {
    webm: {
      sha256: '4023561c712326438ec0ec4a3bb3cd700766202792fbb14ff8057a842181ef3f',
      mime: 'video/webm',
      bytes: 1065373,
      file: 'night-raven/4023561c712326438ec0ec4a3bb3cd700766202792fbb14ff8057a842181ef3f.webm',
    },
    poster: {
      sha256: 'f9e7e08eaa861f1afa422cae071a4c667e1ef56b1dba1e592c55225f31f75e13',
      mime: 'image/jpeg',
      bytes: 114459,
      file: 'night-raven/f9e7e08eaa861f1afa422cae071a4c667e1ef56b1dba1e592c55225f31f75e13.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '71844896b6c1ddbebe49976745c29d104ee277a88e8b493c2e49d401868ebb9d',
        mime: 'video/webm',
        bytes: 713944,
        file: 'night-raven/71844896b6c1ddbebe49976745c29d104ee277a88e8b493c2e49d401868ebb9d.webm',
      },
      poster: {
        sha256: '4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf',
        mime: 'image/jpeg',
        bytes: 54069,
        file: 'night-raven/4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf.jpg',
      },
    },
    brb: {
      webm: {
        sha256: '6c4de56fc39cfd02e3cdfb2313753d43cf75006b5e769e1b02afc955ea111ce8',
        mime: 'video/webm',
        bytes: 782882,
        file: 'night-raven/6c4de56fc39cfd02e3cdfb2313753d43cf75006b5e769e1b02afc955ea111ce8.webm',
      },
      poster: {
        sha256: '268bfb194fd16e0408d2cd6ae95cebca45ef738abe15ce2d325227aaf1ae7ccb',
        mime: 'image/jpeg',
        bytes: 104148,
        file: 'night-raven/268bfb194fd16e0408d2cd6ae95cebca45ef738abe15ce2d325227aaf1ae7ccb.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '3cb38ea531e3ee27031122325667cbf8f5315b5b80fa57d2a46022b6d565ad9c',
      mime: 'video/webm',
      bytes: 2946252,
      file: 'night-raven/3cb38ea531e3ee27031122325667cbf8f5315b5b80fa57d2a46022b6d565ad9c.webm',
    },
    mac: {
      sha256: 'db8a94d47efc6a5c64ea7ca8a6b693398f83d80f0a8b1a7b59183984df19f3a9',
      mime: 'video/mp4',
      bytes: 5465985,
      file: 'night-raven/db8a94d47efc6a5c64ea7ca8a6b693398f83d80f0a8b1a7b59183984df19f3a9.mp4',
    },
  },
} as const satisfies {
  loop: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<
    Record<
      'starting_soon' | 'brb' | 'ending' | 'just_chatting',
      { webm: MediaFile; poster: MediaFile }
    >
  >
  alert?: { webm: MediaFile; mac: MediaFile }
}
