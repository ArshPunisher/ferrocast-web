// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const viperSightMedia = {
  loop: {
    webm: {
      sha256: 'e004ee6993abe2097a1cb86d8a2530ae667fa28d551cbe12b1c64ad7d2b7ee2b',
      mime: 'video/webm',
      bytes: 971493,
      file: 'viper-sight/e004ee6993abe2097a1cb86d8a2530ae667fa28d551cbe12b1c64ad7d2b7ee2b.webm',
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
        sha256: '6184e29c402816a18ba32e059bb0741d606be9f402093e4adc10c3dda567cbe3',
        mime: 'video/webm',
        bytes: 809767,
        file: 'viper-sight/6184e29c402816a18ba32e059bb0741d606be9f402093e4adc10c3dda567cbe3.webm',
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
      sha256: 'e5e917705d517cf264b39a8e31583b67e18046ee75aeb7aab6598e940b50a778',
      mime: 'video/webm',
      bytes: 3632998,
      file: 'viper-sight/e5e917705d517cf264b39a8e31583b67e18046ee75aeb7aab6598e940b50a778.webm',
    },
    mac: {
      sha256: 'e47067594ca682228aea58be3cf33f2805178d08637fd3b358665ebff05fb5b6',
      mime: 'video/mp4',
      bytes: 6278767,
      file: 'viper-sight/e47067594ca682228aea58be3cf33f2805178d08637fd3b358665ebff05fb5b6.mp4',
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
