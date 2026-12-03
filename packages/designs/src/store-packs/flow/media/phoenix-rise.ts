// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const phoenixRiseMedia = {
  loop: {
    webm: {
      sha256: '1a59a26ebbd122ee8c09d62753cd95a4317dc6b1ca0c2a396adbcc61671f4368',
      mime: 'video/webm',
      bytes: 1756749,
      file: 'phoenix-rise/1a59a26ebbd122ee8c09d62753cd95a4317dc6b1ca0c2a396adbcc61671f4368.webm',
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
        sha256: '477b8a5da3053ac271924363a867392433224fcb2da02d9b411b2985ad58bb37',
        mime: 'video/webm',
        bytes: 1103225,
        file: 'phoenix-rise/477b8a5da3053ac271924363a867392433224fcb2da02d9b411b2985ad58bb37.webm',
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
      sha256: '1fbdb336af914db0ebc6ef999d542f6f6abeea1a8cc520e5331148ca9f245022',
      mime: 'video/webm',
      bytes: 1407204,
      file: 'phoenix-rise/1fbdb336af914db0ebc6ef999d542f6f6abeea1a8cc520e5331148ca9f245022.webm',
    },
    mac: {
      sha256: 'f8eec6cc9350bf4382ac384dfd857558b962229dfb10f72d379f660d4ef4ddd6',
      mime: 'video/mp4',
      bytes: 2138578,
      file: 'phoenix-rise/f8eec6cc9350bf4382ac384dfd857558b962229dfb10f72d379f660d4ef4ddd6.mp4',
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
