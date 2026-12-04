// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const pixelPierMedia = {
  loop: {
    webm: {
      sha256: '098a0a1debafd7b9cc02ad67322db851d120c7c8ce0d6c9c7439ed87cf8044a8',
      mime: 'video/webm',
      bytes: 403650,
      file: 'pixel-pier/098a0a1debafd7b9cc02ad67322db851d120c7c8ce0d6c9c7439ed87cf8044a8.webm',
    },
    poster: {
      sha256: '55de3a5ceaf434ce190ce597d349b72dd8e887e9250997f791d5b9801702c940',
      mime: 'image/jpeg',
      bytes: 62744,
      file: 'pixel-pier/55de3a5ceaf434ce190ce597d349b72dd8e887e9250997f791d5b9801702c940.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '335586377c3afb1930ac8eb902213dd3ba9285df999e7763250839f1060c13c1',
        mime: 'video/webm',
        bytes: 117945,
        file: 'pixel-pier/335586377c3afb1930ac8eb902213dd3ba9285df999e7763250839f1060c13c1.webm',
      },
      poster: {
        sha256: 'aa5d78c959f5650859948b68abf15d4d188d3f0f5b55bca6c0cc8a44462d48a1',
        mime: 'image/jpeg',
        bytes: 11901,
        file: 'pixel-pier/aa5d78c959f5650859948b68abf15d4d188d3f0f5b55bca6c0cc8a44462d48a1.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '41ba8121b365d50eada094be2b01fe2fc5eaa3b99cb7210f479ab0dc4f50547e',
      mime: 'video/webm',
      bytes: 2130702,
      file: 'pixel-pier/41ba8121b365d50eada094be2b01fe2fc5eaa3b99cb7210f479ab0dc4f50547e.webm',
    },
    mac: {
      sha256: '1001dcb5b374a1e483caed015f67feed6da9bea7cd44c8f0411fa706bf7b9290',
      mime: 'video/mp4',
      bytes: 3675465,
      file: 'pixel-pier/1001dcb5b374a1e483caed015f67feed6da9bea7cd44c8f0411fa706bf7b9290.mp4',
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
