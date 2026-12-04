// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const lanternReefMedia = {
  loop: {
    webm: {
      sha256: '2dca674a850880d8533a87f5d4be42e2b85e23c95683d84079776d32d5c971c8',
      mime: 'video/webm',
      bytes: 770458,
      file: 'lantern-reef/2dca674a850880d8533a87f5d4be42e2b85e23c95683d84079776d32d5c971c8.webm',
    },
    poster: {
      sha256: '45a305fd20b19fc45c9c730952b8fc1919954e2ba5a771244c4d4868253ebe9f',
      mime: 'image/jpeg',
      bytes: 84829,
      file: 'lantern-reef/45a305fd20b19fc45c9c730952b8fc1919954e2ba5a771244c4d4868253ebe9f.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'b13de27865d1cd0e9344d73f09354e76f8e84bada7f2e252c9e8c6bb04a13e1d',
        mime: 'video/webm',
        bytes: 730895,
        file: 'lantern-reef/b13de27865d1cd0e9344d73f09354e76f8e84bada7f2e252c9e8c6bb04a13e1d.webm',
      },
      poster: {
        sha256: 'c4574332ab772b97b945866348bae38baa32c5bb3ff7cf85e5cfa5a40550e1b2',
        mime: 'image/jpeg',
        bytes: 80597,
        file: 'lantern-reef/c4574332ab772b97b945866348bae38baa32c5bb3ff7cf85e5cfa5a40550e1b2.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: 'ea30be55a5efaff9aef8ed1d8f0d45f7745570635dbbf2f78ac35501af59e4bb',
      mime: 'video/webm',
      bytes: 2906391,
      file: 'lantern-reef/ea30be55a5efaff9aef8ed1d8f0d45f7745570635dbbf2f78ac35501af59e4bb.webm',
    },
    mac: {
      sha256: 'ae66d7e8375cd855cd0b6502055d8dede79aa9b4acc4b91ba4e87d515f48ad04',
      mime: 'video/mp4',
      bytes: 5183711,
      file: 'lantern-reef/ae66d7e8375cd855cd0b6502055d8dede79aa9b4acc4b91ba4e87d515f48ad04.mp4',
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
