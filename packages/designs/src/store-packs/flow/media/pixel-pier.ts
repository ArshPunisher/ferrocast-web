// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const pixelPierMedia = {
  scenes: {
    just_chatting: {
      webm: {
        sha256: '30e6c9d155f3424cfaeb6748958d6bc7718d979dd0267098684db3a5bbe5e4b2',
        mime: 'video/webm',
        bytes: 274059,
        file: 'pixel-pier/30e6c9d155f3424cfaeb6748958d6bc7718d979dd0267098684db3a5bbe5e4b2.webm',
      },
      poster: {
        sha256: 'deea09b88d5d6003eec3ad42e8b47182b5ded8fd1b2f1e85090da5c3972e4c40',
        mime: 'image/jpeg',
        bytes: 32961,
        file: 'pixel-pier/deea09b88d5d6003eec3ad42e8b47182b5ded8fd1b2f1e85090da5c3972e4c40.jpg',
      },
    },
  },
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
