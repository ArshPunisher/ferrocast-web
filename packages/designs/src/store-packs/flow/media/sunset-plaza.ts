// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const sunsetPlazaMedia = {
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'c18d766f7422178417b3f97c8e2a895ad0d9c4fbf1409e18fed94dd3c9382c80',
        mime: 'video/webm',
        bytes: 446487,
        file: 'sunset-plaza/c18d766f7422178417b3f97c8e2a895ad0d9c4fbf1409e18fed94dd3c9382c80.webm',
      },
      poster: {
        sha256: '7c8e77b39c0820cf8f048141d2d96b842f0b9bf08ef3c0dff59bbad3d0baa63e',
        mime: 'image/jpeg',
        bytes: 60934,
        file: 'sunset-plaza/7c8e77b39c0820cf8f048141d2d96b842f0b9bf08ef3c0dff59bbad3d0baa63e.jpg',
      },
    },
  },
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
