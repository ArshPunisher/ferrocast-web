// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const mochiMeadowMedia = {
  loop: {
    webm: {
      sha256: '7007bffb1f5e0728f921ce50363f9da6cd3b0325435454640da50d798b143d60',
      mime: 'video/webm',
      bytes: 282951,
      file: 'mochi-meadow/7007bffb1f5e0728f921ce50363f9da6cd3b0325435454640da50d798b143d60.webm',
    },
    poster: {
      sha256: '679d5a2108b049c6ab94a02fbefc08b746ee9cb6e5ccafc7899d050f39365147',
      mime: 'image/jpeg',
      bytes: 36155,
      file: 'mochi-meadow/679d5a2108b049c6ab94a02fbefc08b746ee9cb6e5ccafc7899d050f39365147.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '933d3b8ba49b6b918344ca7e3c7babd956ef9151632d2883502668946af0f0af',
        mime: 'video/webm',
        bytes: 69591,
        file: 'mochi-meadow/933d3b8ba49b6b918344ca7e3c7babd956ef9151632d2883502668946af0f0af.webm',
      },
      poster: {
        sha256: 'c3a1dfc8aeb50489513d18a3a5215d328354646dc8fc0328de7ba291c24f6ed5',
        mime: 'image/jpeg',
        bytes: 7478,
        file: 'mochi-meadow/c3a1dfc8aeb50489513d18a3a5215d328354646dc8fc0328de7ba291c24f6ed5.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '7312994b3385c916075be5ebdcd1f853ba7aa6995a5d2d1c8dbdcef02bdcc98c',
      mime: 'video/webm',
      bytes: 1688690,
      file: 'mochi-meadow/7312994b3385c916075be5ebdcd1f853ba7aa6995a5d2d1c8dbdcef02bdcc98c.webm',
    },
    mac: {
      sha256: '474ff148356cf811cb0d5bd44885ae9526e4656fb35c8e1c1b61b055e6c4e006',
      mime: 'video/mp4',
      bytes: 3830661,
      file: 'mochi-meadow/474ff148356cf811cb0d5bd44885ae9526e4656fb35c8e1c1b61b055e6c4e006.mp4',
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
