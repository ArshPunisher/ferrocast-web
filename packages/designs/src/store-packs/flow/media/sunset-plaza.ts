// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const sunsetPlazaMedia = {
  loop: {
    webm: {
      sha256: '9ad7fe076693fa6d10a1faabcfa508f740652669f583bc075e2fe81fc61f7e79',
      mime: 'video/webm',
      bytes: 1235386,
      file: 'sunset-plaza/9ad7fe076693fa6d10a1faabcfa508f740652669f583bc075e2fe81fc61f7e79.webm',
    },
    poster: {
      sha256: 'e851f353e9fe3bb753457a4e3fbd2bb8a7df82409b9790b1a5d8db2cf4c1e4d2',
      mime: 'image/jpeg',
      bytes: 127949,
      file: 'sunset-plaza/e851f353e9fe3bb753457a4e3fbd2bb8a7df82409b9790b1a5d8db2cf4c1e4d2.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '202091bf3217590ce8604d22f61693b6db0ff3f84fa6f412054dbf0b366b6574',
        mime: 'video/webm',
        bytes: 373360,
        file: 'sunset-plaza/202091bf3217590ce8604d22f61693b6db0ff3f84fa6f412054dbf0b366b6574.webm',
      },
      poster: {
        sha256: '6d3f5422436812fb9049b9d0adfe5d077940a23a157644c3ea14fe58cff3c71d',
        mime: 'image/jpeg',
        bytes: 50043,
        file: 'sunset-plaza/6d3f5422436812fb9049b9d0adfe5d077940a23a157644c3ea14fe58cff3c71d.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '424aecaac98d31c669f5029452bd5111f336aa92f65b199c7c7e21ec379e0904',
      mime: 'video/webm',
      bytes: 1849725,
      file: 'sunset-plaza/424aecaac98d31c669f5029452bd5111f336aa92f65b199c7c7e21ec379e0904.webm',
    },
    mac: {
      sha256: '041a3c7fd73583c37f2fede2d4db825ff3161bad4884d3e618f2b358caa0868e',
      mime: 'video/mp4',
      bytes: 3363761,
      file: 'sunset-plaza/041a3c7fd73583c37f2fede2d4db825ff3161bad4884d3e618f2b358caa0868e.mp4',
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
