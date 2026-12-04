// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const phoenixRiseMedia = {
  loop: {
    webm: {
      sha256: '4cf3bb8131a70745b69a5c6cb08213685d8aecd6f84263d7bebf5cd31056fc04',
      mime: 'video/webm',
      bytes: 1756749,
      file: 'phoenix-rise/4cf3bb8131a70745b69a5c6cb08213685d8aecd6f84263d7bebf5cd31056fc04.webm',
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
        sha256: 'aea68617ea7502618f47b9fad3b5f51e88cdb23023eddc723c0824f03263e8f9',
        mime: 'video/webm',
        bytes: 1103225,
        file: 'phoenix-rise/aea68617ea7502618f47b9fad3b5f51e88cdb23023eddc723c0824f03263e8f9.webm',
      },
      poster: {
        sha256: '73a1a7a1cb6fb3831f5552093ed562b42b105f765eb9140c882d0d40bb3ae673',
        mime: 'image/jpeg',
        bytes: 73176,
        file: 'phoenix-rise/73a1a7a1cb6fb3831f5552093ed562b42b105f765eb9140c882d0d40bb3ae673.jpg',
      },
    },
    brb: {
      webm: {
        sha256: '32c1eda46eb5c628be6926bc5a40c25e3df3c9df7299248857db27417fa9a5bc',
        mime: 'video/webm',
        bytes: 1313805,
        file: 'phoenix-rise/32c1eda46eb5c628be6926bc5a40c25e3df3c9df7299248857db27417fa9a5bc.webm',
      },
      poster: {
        sha256: '4258c6603338e0761bc849c5288fa79b86e44186b8635df936d2fde0c6e4c6a4',
        mime: 'image/jpeg',
        bytes: 139531,
        file: 'phoenix-rise/4258c6603338e0761bc849c5288fa79b86e44186b8635df936d2fde0c6e4c6a4.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: 'aba5844971afb775c165b3bb25be422efdf304e0ef32bc006856935e22dcc8e5',
      mime: 'video/webm',
      bytes: 3713559,
      file: 'phoenix-rise/aba5844971afb775c165b3bb25be422efdf304e0ef32bc006856935e22dcc8e5.webm',
    },
    mac: {
      sha256: '2e2022d3fa2fe5fd12975ec6be2712329284a2182a2c79a7f38a300c25156555',
      mime: 'video/mp4',
      bytes: 6434271,
      file: 'phoenix-rise/2e2022d3fa2fe5fd12975ec6be2712329284a2182a2c79a7f38a300c25156555.mp4',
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
