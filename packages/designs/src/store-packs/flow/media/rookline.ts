// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const rooklineMedia = {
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
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'c9efbd5eaa9aab5420353ab50fc3ab7e51d6dfcbac056e10b246c7c70300dea4',
        mime: 'video/webm',
        bytes: 234222,
        file: 'rookline/c9efbd5eaa9aab5420353ab50fc3ab7e51d6dfcbac056e10b246c7c70300dea4.webm',
      },
      poster: {
        sha256: '43cedc0da3c73f12121bfaf3a392d2474f2a873a992c9380b70c5a2cb3555535',
        mime: 'image/jpeg',
        bytes: 29872,
        file: 'rookline/43cedc0da3c73f12121bfaf3a392d2474f2a873a992c9380b70c5a2cb3555535.jpg',
      },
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
