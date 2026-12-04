// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const phoenixRiseMedia = {
  loop: {
    webm: {
      sha256: 'b279c3a38537d3ec5d0447b232f3a3ab7ace256d529ab9d84a2315a3717c8792',
      mime: 'video/webm',
      bytes: 1756749,
      file: 'phoenix-rise/b279c3a38537d3ec5d0447b232f3a3ab7ace256d529ab9d84a2315a3717c8792.webm',
    },
    poster: {
      sha256: '001934320dcdfc26737af3d35ffc07fe02530c1c72b26c639e8f87869adff4e3',
      mime: 'image/jpeg',
      bytes: 145638,
      file: 'phoenix-rise/001934320dcdfc26737af3d35ffc07fe02530c1c72b26c639e8f87869adff4e3.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '786a6dd7d434bc57e882ce6f21be1a79047ea8cd6f702f2e25079e7d2503835b',
        mime: 'video/webm',
        bytes: 1103225,
        file: 'phoenix-rise/786a6dd7d434bc57e882ce6f21be1a79047ea8cd6f702f2e25079e7d2503835b.webm',
      },
      poster: {
        sha256: '73a1a7a1cb6fb3831f5552093ed562b42b105f765eb9140c882d0d40bb3ae673',
        mime: 'image/jpeg',
        bytes: 73176,
        file: 'phoenix-rise/73a1a7a1cb6fb3831f5552093ed562b42b105f765eb9140c882d0d40bb3ae673.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '82c3845172e95fb3b064c844cb56f24d8b49e908f5c0ab5e39d754033d112945',
      mime: 'video/webm',
      bytes: 3713559,
      file: 'phoenix-rise/82c3845172e95fb3b064c844cb56f24d8b49e908f5c0ab5e39d754033d112945.webm',
    },
    mac: {
      sha256: '886793eca33923a07ec716fe84efc736fe00d60495c9b758479aacf3d868e0c2',
      mime: 'video/mp4',
      bytes: 6434271,
      file: 'phoenix-rise/886793eca33923a07ec716fe84efc736fe00d60495c9b758479aacf3d868e0c2.mp4',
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
