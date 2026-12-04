// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const rooklineMedia = {
  scenes: {
    just_chatting: {
      webm: {
        sha256: '07c9591bbef089fa0d09359972ae7d07a81fc811e95afeeb4809c5e05787df8f',
        mime: 'video/webm',
        bytes: 325184,
        file: 'rookline/07c9591bbef089fa0d09359972ae7d07a81fc811e95afeeb4809c5e05787df8f.webm',
      },
      poster: {
        sha256: '9f104a1d0086309a3e9b65989664d4ce12b6d4b648c486a95b765498002ad93a',
        mime: 'image/jpeg',
        bytes: 43604,
        file: 'rookline/9f104a1d0086309a3e9b65989664d4ce12b6d4b648c486a95b765498002ad93a.jpg',
      },
    },
  },
  loop: {
    webm: {
      sha256: '89d118013b9b6a1325a4aa7a8c65fd8a143ef052ae12d60b3983c4f689be01c0',
      mime: 'video/webm',
      bytes: 987051,
      file: 'rookline/89d118013b9b6a1325a4aa7a8c65fd8a143ef052ae12d60b3983c4f689be01c0.webm',
    },
    poster: {
      sha256: 'a7571412928d653f14ee25f6e2b11fe6a9a69016b9f3a2f86df687e3165a7cc4',
      mime: 'image/jpeg',
      bytes: 119588,
      file: 'rookline/a7571412928d653f14ee25f6e2b11fe6a9a69016b9f3a2f86df687e3165a7cc4.jpg',
    },
  },
  alert: {
    webm: {
      sha256: 'fe806c6ec83715b5ca3f48eff4b64d2d7f947bef56f12c587ccdde97bc3c315a',
      mime: 'video/webm',
      bytes: 1232690,
      file: 'rookline/fe806c6ec83715b5ca3f48eff4b64d2d7f947bef56f12c587ccdde97bc3c315a.webm',
    },
    mac: {
      sha256: '32b1d81d84905b6f5ac9ae0ee721630a0d3d71aa82ab5129efc936b6061e07a6',
      mime: 'video/mp4',
      bytes: 2612303,
      file: 'rookline/32b1d81d84905b6f5ac9ae0ee721630a0d3d71aa82ab5129efc936b6061e07a6.mp4',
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
