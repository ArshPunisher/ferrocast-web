// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const nightRavenMedia = {
  loop: {
    webm: {
      sha256: '0ee28c7ea86d804224452fb9cbc3e6b205ef5624eacdc610efb79cfa56f9d5aa',
      mime: 'video/webm',
      bytes: 1065373,
      file: 'night-raven/0ee28c7ea86d804224452fb9cbc3e6b205ef5624eacdc610efb79cfa56f9d5aa.webm',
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
        sha256: '05eab3b2ca2d212b469f83e3712cec923fa6a0c3842d3d288b48d12ca3ab0ed0',
        mime: 'video/webm',
        bytes: 713944,
        file: 'night-raven/05eab3b2ca2d212b469f83e3712cec923fa6a0c3842d3d288b48d12ca3ab0ed0.webm',
      },
      poster: {
        sha256: '4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf',
        mime: 'image/jpeg',
        bytes: 54069,
        file: 'night-raven/4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '57a530df1b6cefae676fff5475d6ea22d1d24e03994d7d8bdb3d4642c87cddbe',
      mime: 'video/webm',
      bytes: 2946252,
      file: 'night-raven/57a530df1b6cefae676fff5475d6ea22d1d24e03994d7d8bdb3d4642c87cddbe.webm',
    },
    mac: {
      sha256: 'c3707f5f15571a3f11304b936246c31f3f9e904ea467b05a239d562ade58b006',
      mime: 'video/mp4',
      bytes: 5465985,
      file: 'night-raven/c3707f5f15571a3f11304b936246c31f3f9e904ea467b05a239d562ade58b006.mp4',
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
