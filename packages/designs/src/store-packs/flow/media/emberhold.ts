// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const emberholdMedia = {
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
  scenes: {
    just_chatting: {
      webm: {
        sha256: '31806c1d45a75eec10992f663c16289cf2156fdc69a6f5b7819d6ec22feb65eb',
        mime: 'video/webm',
        bytes: 253190,
        file: 'emberhold/31806c1d45a75eec10992f663c16289cf2156fdc69a6f5b7819d6ec22feb65eb.webm',
      },
      poster: {
        sha256: '901590367202be6108b7228274d275ff655a6c326afd594d50530bf3c2e1ccf6',
        mime: 'image/jpeg',
        bytes: 42522,
        file: 'emberhold/901590367202be6108b7228274d275ff655a6c326afd594d50530bf3c2e1ccf6.jpg',
      },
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
