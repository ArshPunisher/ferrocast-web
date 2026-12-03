// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const oniBladeMedia = {
  loop: {
    webm: {
      sha256: '21f0d634ab749b018739641076426b0507439dad8fe208ae390b85c16426024a',
      mime: 'video/webm',
      bytes: 1237945,
      file: 'oni-blade/21f0d634ab749b018739641076426b0507439dad8fe208ae390b85c16426024a.webm',
    },
    poster: {
      sha256: 'bbc4521d4da1399f78dd841918fb5fe8c20cfe396045f869c524e9e30a70a678',
      mime: 'image/jpeg',
      bytes: 92348,
      file: 'oni-blade/bbc4521d4da1399f78dd841918fb5fe8c20cfe396045f869c524e9e30a70a678.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'c67eaf5446a99087736ee0a0ceceaa1aa12ef24ad9f8cbfb385d3c21420b1f66',
        mime: 'video/webm',
        bytes: 663788,
        file: 'oni-blade/c67eaf5446a99087736ee0a0ceceaa1aa12ef24ad9f8cbfb385d3c21420b1f66.webm',
      },
      poster: {
        sha256: 'b80254b699e07631041b57f6fb7d3e40652ec131cba830d8ec97e6e3cca980d6',
        mime: 'image/jpeg',
        bytes: 42008,
        file: 'oni-blade/b80254b699e07631041b57f6fb7d3e40652ec131cba830d8ec97e6e3cca980d6.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '6f27a1e582eda97cf885dbfc26d76d7c30657d8a6b0b6f1c5b48e792096a298e',
      mime: 'video/webm',
      bytes: 1561363,
      file: 'oni-blade/6f27a1e582eda97cf885dbfc26d76d7c30657d8a6b0b6f1c5b48e792096a298e.webm',
    },
    mac: {
      sha256: '178fd89a642d6190fded03ade4bf8da5e1fed0b25182516cbdbb02af6716d61e',
      mime: 'video/mp4',
      bytes: 2415021,
      file: 'oni-blade/178fd89a642d6190fded03ade4bf8da5e1fed0b25182516cbdbb02af6716d61e.mp4',
    },
  },
} as const satisfies {
  loop: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<
    Record<
      'starting_soon' | 'brb' | 'ending' | 'just_chatting',
      { webm: MediaFile; poster: MediaFile }
    >
  >
  alert?: { webm: MediaFile; mac: MediaFile }
}
