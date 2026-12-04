// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const vectorOpsMedia = {
  loop: {
    webm: {
      sha256: 'f8a987ccf0e44145ff4f60577ea81a0d835072dfb36b3b1440a560f0944f9870',
      mime: 'video/webm',
      bytes: 1193697,
      file: 'vector-ops/f8a987ccf0e44145ff4f60577ea81a0d835072dfb36b3b1440a560f0944f9870.webm',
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
        sha256: 'ebd74938b86ccc3d5b85d09d8513348bf09d6d47a3c8ea7520464ffdc6d48ce9',
        mime: 'video/webm',
        bytes: 584899,
        file: 'vector-ops/ebd74938b86ccc3d5b85d09d8513348bf09d6d47a3c8ea7520464ffdc6d48ce9.webm',
      },
      poster: {
        sha256: '41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe',
        mime: 'image/jpeg',
        bytes: 50478,
        file: 'vector-ops/41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe.jpg',
      },
    },
    brb: {
      webm: {
        sha256: '84ecf942a7c286375c5850a68649d04a8f4df9c0f33791c715f1a36a57d042e0',
        mime: 'video/webm',
        bytes: 952329,
        file: 'vector-ops/84ecf942a7c286375c5850a68649d04a8f4df9c0f33791c715f1a36a57d042e0.webm',
      },
      poster: {
        sha256: '40e0ffac74633a0e72389ea4f5b48d636c1bc5c92a88a3aa2ec0f1da415c1429',
        mime: 'image/jpeg',
        bytes: 118816,
        file: 'vector-ops/40e0ffac74633a0e72389ea4f5b48d636c1bc5c92a88a3aa2ec0f1da415c1429.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '7cf1ba4749f925a5a20fdcb9b97d3255ec02f90eac9c4b2d727d0f453167ed87',
      mime: 'video/webm',
      bytes: 1308140,
      file: 'vector-ops/7cf1ba4749f925a5a20fdcb9b97d3255ec02f90eac9c4b2d727d0f453167ed87.webm',
    },
    mac: {
      sha256: 'bedfed0bda143f0d2ea119a7c6e02aa7dbb1e663c2adf68c11b651687583ee5b',
      mime: 'video/mp4',
      bytes: 2255043,
      file: 'vector-ops/bedfed0bda143f0d2ea119a7c6e02aa7dbb1e663c2adf68c11b651687583ee5b.mp4',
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
