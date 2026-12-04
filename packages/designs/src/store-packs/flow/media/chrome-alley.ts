// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const chromeAlleyMedia = {
  loop: {
    webm: {
      sha256: 'fd010832dc8dfc6371abaee180ed9f5b22b9033386b984042539c8b09864224e',
      mime: 'video/webm',
      bytes: 1042555,
      file: 'chrome-alley/fd010832dc8dfc6371abaee180ed9f5b22b9033386b984042539c8b09864224e.webm',
    },
    poster: {
      sha256: 'b8d48ef5adfdaeb016b8550f356351cd4eead13df5885ea1b0609658ad896215',
      mime: 'image/jpeg',
      bytes: 139751,
      file: 'chrome-alley/b8d48ef5adfdaeb016b8550f356351cd4eead13df5885ea1b0609658ad896215.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '10954b9ecd68ace11ddc21c9e5846972db128a222bdfff95bd4b1124e2879897',
        mime: 'video/webm',
        bytes: 1036888,
        file: 'chrome-alley/10954b9ecd68ace11ddc21c9e5846972db128a222bdfff95bd4b1124e2879897.webm',
      },
      poster: {
        sha256: 'be6039743ab778356a532ae74700f388dbc5ed7a33b2c7ea25be6c8918a92a9a',
        mime: 'image/jpeg',
        bytes: 137732,
        file: 'chrome-alley/be6039743ab778356a532ae74700f388dbc5ed7a33b2c7ea25be6c8918a92a9a.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: 'f8c1fe1305529147e12e46aca6db09a8f01e5ea47266e3d8405f29c751476895',
      mime: 'video/webm',
      bytes: 3425444,
      file: 'chrome-alley/f8c1fe1305529147e12e46aca6db09a8f01e5ea47266e3d8405f29c751476895.webm',
    },
    mac: {
      sha256: '83fedf3b5a443dc33717d2deb8dd3c5f8670eb4321c3f6d65c948b299e222158',
      mime: 'video/mp4',
      bytes: 4679801,
      file: 'chrome-alley/83fedf3b5a443dc33717d2deb8dd3c5f8670eb4321c3f6d65c948b299e222158.mp4',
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
