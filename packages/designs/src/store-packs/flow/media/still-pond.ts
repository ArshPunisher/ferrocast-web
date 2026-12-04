// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const stillPondMedia = {
  loop: {
    webm: {
      sha256: '8d415aa53febbfb40d997c8651a724bb6c063fd27aa38983c228d044677e6e17',
      mime: 'video/webm',
      bytes: 335257,
      file: 'still-pond/8d415aa53febbfb40d997c8651a724bb6c063fd27aa38983c228d044677e6e17.webm',
    },
    poster: {
      sha256: 'fd2e7a3e6566fc22c36a4dad8fef7eba14672b09b5555724e4a1bb6b3c782d50',
      mime: 'image/jpeg',
      bytes: 53227,
      file: 'still-pond/fd2e7a3e6566fc22c36a4dad8fef7eba14672b09b5555724e4a1bb6b3c782d50.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'c376cdccbc8b37fd2265703db25ec921d00574e11f2b7790832fb75c047bfa79',
        mime: 'video/webm',
        bytes: 51191,
        file: 'still-pond/c376cdccbc8b37fd2265703db25ec921d00574e11f2b7790832fb75c047bfa79.webm',
      },
      poster: {
        sha256: '95426e4f5d23fd0887fe8f3ec69d803d9e43c0db945e2afa53c4184d64355b67',
        mime: 'image/jpeg',
        bytes: 7581,
        file: 'still-pond/95426e4f5d23fd0887fe8f3ec69d803d9e43c0db945e2afa53c4184d64355b67.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '5ff020f8545c0ed92c0f5e25d1ba59190bf99610939b1d972ec4ca748a78f9bc',
      mime: 'video/webm',
      bytes: 520300,
      file: 'still-pond/5ff020f8545c0ed92c0f5e25d1ba59190bf99610939b1d972ec4ca748a78f9bc.webm',
    },
    mac: {
      sha256: '27161e3cd0d94a6bb452cb4e95874fbf20586b3e6f6eb8dac586df785f4a2db0',
      mime: 'video/mp4',
      bytes: 1670018,
      file: 'still-pond/27161e3cd0d94a6bb452cb4e95874fbf20586b3e6f6eb8dac586df785f4a2db0.mp4',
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
