// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const phoenixRiseMedia = {
  loop: {
    webm: {
      sha256: '783632de49347a8ca21fdcca529c951212c7c3dfe84e7ab683e5c06b6a0cc37e',
      mime: 'video/webm',
      bytes: 1756749,
      file: 'phoenix-rise/783632de49347a8ca21fdcca529c951212c7c3dfe84e7ab683e5c06b6a0cc37e.webm',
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
        sha256: '5cf6dfe8787bf1864fcf2217d0c271aea99362c07a75e259284a58dac666818b',
        mime: 'video/webm',
        bytes: 1103225,
        file: 'phoenix-rise/5cf6dfe8787bf1864fcf2217d0c271aea99362c07a75e259284a58dac666818b.webm',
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
        sha256: 'df89b109f67818f641bfc32ca90488bf2850c134e5f7c967018747744a088480',
        mime: 'video/webm',
        bytes: 1298526,
        file: 'phoenix-rise/df89b109f67818f641bfc32ca90488bf2850c134e5f7c967018747744a088480.webm',
      },
      poster: {
        sha256: 'c77d9c2ed9e38c30bf658da9c9d2a0e11547363d815870e46406d458125dbe7f',
        mime: 'image/jpeg',
        bytes: 140233,
        file: 'phoenix-rise/c77d9c2ed9e38c30bf658da9c9d2a0e11547363d815870e46406d458125dbe7f.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '23f030742b41cdae098d5c70979b21163743485dd8f59ab1ca5a95d2f5d1804d',
      mime: 'video/webm',
      bytes: 3713559,
      file: 'phoenix-rise/23f030742b41cdae098d5c70979b21163743485dd8f59ab1ca5a95d2f5d1804d.webm',
    },
    mac: {
      sha256: '458cd9cb3613ddba2220642f4e0ee952db457c6ed394b3ae93a99a97c7d9fc61',
      mime: 'video/mp4',
      bytes: 6434273,
      file: 'phoenix-rise/458cd9cb3613ddba2220642f4e0ee952db457c6ed394b3ae93a99a97c7d9fc61.mp4',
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
