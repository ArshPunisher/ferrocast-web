// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const vectorOpsMedia = {
  loop: {
    webm: {
      sha256: '793e12866666c9e02e502119ecca396cbba213a86c8f0eae3a245b0798b61717',
      mime: 'video/webm',
      bytes: 1193697,
      file: 'vector-ops/793e12866666c9e02e502119ecca396cbba213a86c8f0eae3a245b0798b61717.webm',
    },
    poster: {
      sha256: '0e63ecb38f5af9c4fd07156a315e888cebdab8ad49064175d22bb6668e53a415',
      mime: 'image/jpeg',
      bytes: 121863,
      file: 'vector-ops/0e63ecb38f5af9c4fd07156a315e888cebdab8ad49064175d22bb6668e53a415.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '9e5778d55bd8c4ef32a8a28ce4a988b50d1fe5b36e0e874d214b569a09bdfd99',
        mime: 'video/webm',
        bytes: 584899,
        file: 'vector-ops/9e5778d55bd8c4ef32a8a28ce4a988b50d1fe5b36e0e874d214b569a09bdfd99.webm',
      },
      poster: {
        sha256: '41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe',
        mime: 'image/jpeg',
        bytes: 50478,
        file: 'vector-ops/41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '9d82792fdc4b2aff235419c822b793e082517252cfce008fcca13f826d76bca2',
      mime: 'video/webm',
      bytes: 1750812,
      file: 'vector-ops/9d82792fdc4b2aff235419c822b793e082517252cfce008fcca13f826d76bca2.webm',
    },
    mac: {
      sha256: 'ef65c8cca0e84f18549dcd58ec83576a5879e9789c0c8f9513c3bf2d56f35c2a',
      mime: 'video/mp4',
      bytes: 2957717,
      file: 'vector-ops/ef65c8cca0e84f18549dcd58ec83576a5879e9789c0c8f9513c3bf2d56f35c2a.mp4',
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
