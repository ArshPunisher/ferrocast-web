// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const spraycanRowMedia = {
  loop: {
    webm: {
      sha256: 'fa6c376acb9f13e3587b9f61791cae30da12e7ac2ff1c03646758101ac3ca770',
      mime: 'video/webm',
      bytes: 1525385,
      file: 'spraycan-row/fa6c376acb9f13e3587b9f61791cae30da12e7ac2ff1c03646758101ac3ca770.webm',
    },
    poster: {
      sha256: '80bfe3c27b9b547fb05ee1cb65c8e79e08e97f40bf0188b8a2c724f043ce04b4',
      mime: 'image/jpeg',
      bytes: 220349,
      file: 'spraycan-row/80bfe3c27b9b547fb05ee1cb65c8e79e08e97f40bf0188b8a2c724f043ce04b4.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '469f407ea8659fea8c814e95c7e295436f2c2dc8663851e529e59e23be69319c',
        mime: 'video/webm',
        bytes: 520170,
        file: 'spraycan-row/469f407ea8659fea8c814e95c7e295436f2c2dc8663851e529e59e23be69319c.webm',
      },
      poster: {
        sha256: 'cbc67211ef992c6882ff37b4dfbc773206f9da7a9cb1b5fe746065c8646f8910',
        mime: 'image/jpeg',
        bytes: 61286,
        file: 'spraycan-row/cbc67211ef992c6882ff37b4dfbc773206f9da7a9cb1b5fe746065c8646f8910.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '064e87b926994a4c0e4bf581f7a875cd24049159d1fc0cb71120a815bb7c357b',
      mime: 'video/webm',
      bytes: 3432326,
      file: 'spraycan-row/064e87b926994a4c0e4bf581f7a875cd24049159d1fc0cb71120a815bb7c357b.webm',
    },
    mac: {
      sha256: '1d3ebcf4159db3030190a25da82eb7bb7d1cd8ee407b28ec8208b07c34e7cc00',
      mime: 'video/mp4',
      bytes: 5413128,
      file: 'spraycan-row/1d3ebcf4159db3030190a25da82eb7bb7d1cd8ee407b28ec8208b07c34e7cc00.mp4',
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
