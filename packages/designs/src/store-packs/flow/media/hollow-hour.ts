// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const hollowHourMedia = {
  loop: {
    webm: {
      sha256: '91ac4dce3368a0137c9b4c209b319304d01dff31c976c5ae611125fe5ab5b8c6',
      mime: 'video/webm',
      bytes: 403897,
      file: 'hollow-hour/91ac4dce3368a0137c9b4c209b319304d01dff31c976c5ae611125fe5ab5b8c6.webm',
    },
    poster: {
      sha256: '71bb3983460e0a903d2f03bea9f4346119a11f4e7a49a247af55361c8e0253c0',
      mime: 'image/jpeg',
      bytes: 69976,
      file: 'hollow-hour/71bb3983460e0a903d2f03bea9f4346119a11f4e7a49a247af55361c8e0253c0.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'cf3b27bb01f3362107ec55e2c9513266dc5edb1a2a118d9d2d678861ded390b9',
        mime: 'video/webm',
        bytes: 161855,
        file: 'hollow-hour/cf3b27bb01f3362107ec55e2c9513266dc5edb1a2a118d9d2d678861ded390b9.webm',
      },
      poster: {
        sha256: 'e8a076fa10b47b0f37854a320d25471624d4cf49500c64ea4e6addffed014525',
        mime: 'image/jpeg',
        bytes: 26915,
        file: 'hollow-hour/e8a076fa10b47b0f37854a320d25471624d4cf49500c64ea4e6addffed014525.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: 'a4215291fad82165df93062bac0c221975c305c2a07a6213c5bb6f9f484e290c',
      mime: 'video/webm',
      bytes: 1867786,
      file: 'hollow-hour/a4215291fad82165df93062bac0c221975c305c2a07a6213c5bb6f9f484e290c.webm',
    },
    mac: {
      sha256: '7e4dfb9d04286dd89bf95571c92073b588235d716a55372f91e1e95a3d6cd80f',
      mime: 'video/mp4',
      bytes: 3283761,
      file: 'hollow-hour/7e4dfb9d04286dd89bf95571c92073b588235d716a55372f91e1e95a3d6cd80f.mp4',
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
