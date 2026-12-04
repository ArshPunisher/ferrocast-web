// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const mochiMeadowMedia = {
  scenes: {
    just_chatting: {
      webm: {
        sha256: '5054a0ed38ff3ee77bcc45753c925112e557c5dfca8565f8f71448a6df4140c5',
        mime: 'video/webm',
        bytes: 163546,
        file: 'mochi-meadow/5054a0ed38ff3ee77bcc45753c925112e557c5dfca8565f8f71448a6df4140c5.webm',
      },
      poster: {
        sha256: 'cb8ab256387882b92eeae4deb946ec957f1534724ebbc948fefe026ea994551a',
        mime: 'image/jpeg',
        bytes: 19749,
        file: 'mochi-meadow/cb8ab256387882b92eeae4deb946ec957f1534724ebbc948fefe026ea994551a.jpg',
      },
    },
  },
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
