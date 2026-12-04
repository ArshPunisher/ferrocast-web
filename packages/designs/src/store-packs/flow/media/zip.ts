// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const zipMedia = {
  alert: {
    webm: {
      sha256: '43b09ba75f8f19078efd7452838c0493fa8550b05e3fa304292c5a1a749df5b3',
      mime: 'video/webm',
      bytes: 1633155,
      file: 'zip/43b09ba75f8f19078efd7452838c0493fa8550b05e3fa304292c5a1a749df5b3.webm',
    },
    mac: {
      sha256: '1332020d586f322bf00ebf3cd67b6e94a227125ea41e6daa62a931e42a2fb0b0',
      mime: 'video/mp4',
      bytes: 2706658,
      file: 'zip/1332020d586f322bf00ebf3cd67b6e94a227125ea41e6daa62a931e42a2fb0b0.mp4',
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
