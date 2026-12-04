// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const windowSeatMedia = {
  loop: {
    webm: {
      sha256: 'a0f8f1fd6e0d96b8ee91e6f25a1a81ffa939ce9eb32be111425cf3fb57db437c',
      mime: 'video/webm',
      bytes: 617878,
      file: 'window-seat/a0f8f1fd6e0d96b8ee91e6f25a1a81ffa939ce9eb32be111425cf3fb57db437c.webm',
    },
    poster: {
      sha256: 'f2330e49aa04c13d058522ef9972bc99aa0452632c7bb8d8c081b07f2ef09ebc',
      mime: 'image/jpeg',
      bytes: 109809,
      file: 'window-seat/f2330e49aa04c13d058522ef9972bc99aa0452632c7bb8d8c081b07f2ef09ebc.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'a15064b0453c25d00a5b6f88295ea477f2fce77835522583dd3c70e861d64cec',
        mime: 'video/webm',
        bytes: 301871,
        file: 'window-seat/a15064b0453c25d00a5b6f88295ea477f2fce77835522583dd3c70e861d64cec.webm',
      },
      poster: {
        sha256: '4730a3090320efd6d2d38137d88c36087138b8d65fc4048646fc644e1bf7b2b6',
        mime: 'image/jpeg',
        bytes: 49719,
        file: 'window-seat/4730a3090320efd6d2d38137d88c36087138b8d65fc4048646fc644e1bf7b2b6.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: 'd7ef5e54d4c04f46b76507f31d14f6dd0c3c0e507bed381a831941e68bcc4ce8',
      mime: 'video/webm',
      bytes: 735010,
      file: 'window-seat/d7ef5e54d4c04f46b76507f31d14f6dd0c3c0e507bed381a831941e68bcc4ce8.webm',
    },
    mac: {
      sha256: '63d9df73b3778045d2f68b0f485b040b4372a5ef355065830e3cf1a07202b9e5',
      mime: 'video/mp4',
      bytes: 2371515,
      file: 'window-seat/63d9df73b3778045d2f68b0f485b040b4372a5ef355065830e3cf1a07202b9e5.mp4',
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
