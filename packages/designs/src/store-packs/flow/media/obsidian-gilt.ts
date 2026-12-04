// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const obsidianGiltMedia = {
  loop: {
    webm: {
      sha256: 'c92ac2787d4d548d150f06a8ae227c6991bc221eee5aed51f3afa13388e5cac7',
      mime: 'video/webm',
      bytes: 387042,
      file: 'obsidian-gilt/c92ac2787d4d548d150f06a8ae227c6991bc221eee5aed51f3afa13388e5cac7.webm',
    },
    poster: {
      sha256: 'fa81dd5f0f4cea3ad4ee83e974abec036e5743c3a50ac1af18ecb43ee5a84f84',
      mime: 'image/jpeg',
      bytes: 56354,
      file: 'obsidian-gilt/fa81dd5f0f4cea3ad4ee83e974abec036e5743c3a50ac1af18ecb43ee5a84f84.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '5893c00c55cc860568e1ff75d6068d96fa595c52463fe3d53c7cf1ee8aca5ba5',
        mime: 'video/webm',
        bytes: 106513,
        file: 'obsidian-gilt/5893c00c55cc860568e1ff75d6068d96fa595c52463fe3d53c7cf1ee8aca5ba5.webm',
      },
      poster: {
        sha256: 'd42adfb562a53a6e73d8362e90f6002474bd75a48a64c7ea6cb027ae3333315d',
        mime: 'image/jpeg',
        bytes: 9285,
        file: 'obsidian-gilt/d42adfb562a53a6e73d8362e90f6002474bd75a48a64c7ea6cb027ae3333315d.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '298fab535c4031474563a02e6cc84eced271b93f49708b4a69b5df8c5bc8a107',
      mime: 'video/webm',
      bytes: 3310337,
      file: 'obsidian-gilt/298fab535c4031474563a02e6cc84eced271b93f49708b4a69b5df8c5bc8a107.webm',
    },
    mac: {
      sha256: '489ef7c4519394c2acab0e786f5bb7b0dc30060be159a8176a801eb4b83b17fa',
      mime: 'video/mp4',
      bytes: 6128494,
      file: 'obsidian-gilt/489ef7c4519394c2acab0e786f5bb7b0dc30060be159a8176a801eb4b83b17fa.mp4',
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
