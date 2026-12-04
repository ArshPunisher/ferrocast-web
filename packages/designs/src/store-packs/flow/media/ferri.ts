// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const ferriMedia = {
  alert: {
    webm: {
      sha256: 'c40a9bc0a9908ddbb1354fc55cead913f40225ee74220dfd032b1708f693822b',
      mime: 'video/webm',
      bytes: 851971,
      file: 'ferri/c40a9bc0a9908ddbb1354fc55cead913f40225ee74220dfd032b1708f693822b.webm',
    },
    mac: {
      sha256: '2f86230406814d1c0818b5b9529b1eca57cf484ebd51de3ce4803d0ecf3a7acf',
      mime: 'video/mp4',
      bytes: 1762959,
      file: 'ferri/2f86230406814d1c0818b5b9529b1eca57cf484ebd51de3ce4803d0ecf3a7acf.mp4',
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
