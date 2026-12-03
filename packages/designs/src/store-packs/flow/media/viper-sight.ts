// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const viperSightMedia = {
  loop: {
    webm: {
      sha256: 'e755f14488e353f012b5f43be367ab4dbcd50fea75fb643ae875ac2053d7bfdc',
      mime: 'video/webm',
      bytes: 971493,
      file: 'viper-sight/e755f14488e353f012b5f43be367ab4dbcd50fea75fb643ae875ac2053d7bfdc.webm',
    },
    poster: {
      sha256: '0c1c63ad89b5bcdd297ca8eb2730ed40b91aa22004b359f6279785e90e950060',
      mime: 'image/jpeg',
      bytes: 99356,
      file: 'viper-sight/0c1c63ad89b5bcdd297ca8eb2730ed40b91aa22004b359f6279785e90e950060.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '352970477b5f62a55bef80ea3fc3d42f62c7b22a28c81ab06338bd335b9fd0fc',
        mime: 'video/webm',
        bytes: 809767,
        file: 'viper-sight/352970477b5f62a55bef80ea3fc3d42f62c7b22a28c81ab06338bd335b9fd0fc.webm',
      },
      poster: {
        sha256: 'a8e46624741ea158acad46b0cf5debb52bcbcf8641e9254e33c5f2d067a157c5',
        mime: 'image/jpeg',
        bytes: 68868,
        file: 'viper-sight/a8e46624741ea158acad46b0cf5debb52bcbcf8641e9254e33c5f2d067a157c5.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: 'df39e90896611636729a94bbbba2fe3b4bc19601c8482607745e282bd4f6a18e',
      mime: 'video/webm',
      bytes: 1524123,
      file: 'viper-sight/df39e90896611636729a94bbbba2fe3b4bc19601c8482607745e282bd4f6a18e.webm',
    },
    mac: {
      sha256: '2480b2fbbf3ea7ef11fac31ac33cccecca769c8ae5db5985e64ffe33aca2be35',
      mime: 'video/mp4',
      bytes: 2379288,
      file: 'viper-sight/2480b2fbbf3ea7ef11fac31ac33cccecca769c8ae5db5985e64ffe33aca2be35.mp4',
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
