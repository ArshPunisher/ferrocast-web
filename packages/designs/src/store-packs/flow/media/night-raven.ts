// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const nightRavenMedia = {
  loop: {
    webm: {
      sha256: 'be5eb42f7fa8806517f643117a7ce18c13eee5ec3e7d437d7fd110965e5d8456',
      mime: 'video/webm',
      bytes: 1065373,
      file: 'night-raven/be5eb42f7fa8806517f643117a7ce18c13eee5ec3e7d437d7fd110965e5d8456.webm',
    },
    poster: {
      sha256: 'f9e7e08eaa861f1afa422cae071a4c667e1ef56b1dba1e592c55225f31f75e13',
      mime: 'image/jpeg',
      bytes: 114459,
      file: 'night-raven/f9e7e08eaa861f1afa422cae071a4c667e1ef56b1dba1e592c55225f31f75e13.jpg',
    },
  },
  alert: {
    sha256: '930c5caf997822b79ccb29ae5de4cf45a64aaaf3ff18e351ada75cad4618c83d',
    mime: 'video/webm',
    bytes: 1105169,
    file: 'night-raven/930c5caf997822b79ccb29ae5de4cf45a64aaaf3ff18e351ada75cad4618c83d.webm',
  },
} as const satisfies {
  loop: { webm: MediaFile; poster: MediaFile }
  alert?: MediaFile
}
