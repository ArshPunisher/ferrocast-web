// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const emberholdMedia = {
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'a331c921ac236039408a722191f8c15a93d7683749c5affff7b04074fabac4ce',
        mime: 'video/webm',
        bytes: 328113,
        file: 'emberhold/a331c921ac236039408a722191f8c15a93d7683749c5affff7b04074fabac4ce.webm',
      },
      poster: {
        sha256: 'eadd0e92232c4f1a7c27617d2aa9e45aa76ece2c0f5a4649ee23d599eaca4886',
        mime: 'image/jpeg',
        bytes: 55633,
        file: 'emberhold/eadd0e92232c4f1a7c27617d2aa9e45aa76ece2c0f5a4649ee23d599eaca4886.jpg',
      },
    },
  },
  loop: {
    webm: {
      sha256: '1bbb1db8e9875e6f91f568aac4eedd3af508fe408e5fafd74ded75218e092acf',
      mime: 'video/webm',
      bytes: 424781,
      file: 'emberhold/1bbb1db8e9875e6f91f568aac4eedd3af508fe408e5fafd74ded75218e092acf.webm',
    },
    poster: {
      sha256: '64a10965f97114c04ee1735379989938e987b55f54743228fe57e981dbb6cb77',
      mime: 'image/jpeg',
      bytes: 76438,
      file: 'emberhold/64a10965f97114c04ee1735379989938e987b55f54743228fe57e981dbb6cb77.jpg',
    },
  },
  alert: {
    webm: {
      sha256: 'e5bed610bd87c689c41828b15be3b9cfe97b82b97a55a02e515bc0c2086151dd',
      mime: 'video/webm',
      bytes: 1766641,
      file: 'emberhold/e5bed610bd87c689c41828b15be3b9cfe97b82b97a55a02e515bc0c2086151dd.webm',
    },
    mac: {
      sha256: '6f0b02872492bb443277abc7881c234283493eafa8b24c757b876a1b0887a058',
      mime: 'video/mp4',
      bytes: 3795523,
      file: 'emberhold/6f0b02872492bb443277abc7881c234283493eafa8b24c757b876a1b0887a058.mp4',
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
