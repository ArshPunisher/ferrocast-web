// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const oniBladeMedia = {
  "loop": {
    "webm": {
      "sha256": "e7e5cf3700f4ef109ce506df031ea5c689f2d8cee8e4f6b93a83efc2c2ecd2f4",
      "mime": "video/webm",
      "bytes": 1237945,
      "file": "oni-blade/e7e5cf3700f4ef109ce506df031ea5c689f2d8cee8e4f6b93a83efc2c2ecd2f4.webm"
    },
    "poster": {
      "sha256": "bbc4521d4da1399f78dd841918fb5fe8c20cfe396045f869c524e9e30a70a678",
      "mime": "image/jpeg",
      "bytes": 92348,
      "file": "oni-blade/bbc4521d4da1399f78dd841918fb5fe8c20cfe396045f869c524e9e30a70a678.jpg"
    }
  },
  "scenes": {
    "just_chatting": {
      "webm": {
        "sha256": "a640920bb05af974510d8afc98ed519c155dc69b09507b5bf08f78b66c814eb8",
        "mime": "video/webm",
        "bytes": 663788,
        "file": "oni-blade/a640920bb05af974510d8afc98ed519c155dc69b09507b5bf08f78b66c814eb8.webm"
      },
      "poster": {
        "sha256": "b80254b699e07631041b57f6fb7d3e40652ec131cba830d8ec97e6e3cca980d6",
        "mime": "image/jpeg",
        "bytes": 42008,
        "file": "oni-blade/b80254b699e07631041b57f6fb7d3e40652ec131cba830d8ec97e6e3cca980d6.jpg"
      }
    },
    "brb": {
      "webm": {
        "sha256": "d0dc73dc6243c10455a95f8f2c2377078f5a4ddd98b9a1919e106ef95f6f4232",
        "mime": "video/webm",
        "bytes": 714108,
        "file": "oni-blade/d0dc73dc6243c10455a95f8f2c2377078f5a4ddd98b9a1919e106ef95f6f4232.webm"
      },
      "poster": {
        "sha256": "a4e2f4b678bdeec47a7b3d302ed37af436a970fdbf602809f42dabdacbb8959f",
        "mime": "image/jpeg",
        "bytes": 98897,
        "file": "oni-blade/a4e2f4b678bdeec47a7b3d302ed37af436a970fdbf602809f42dabdacbb8959f.jpg"
      }
    }
  },
  "alert": {
    "webm": {
      "sha256": "df96de3eaa5934979b1449d48e8ee365a938a8022b1eb6eba5f070607006ad98",
      "mime": "video/webm",
      "bytes": 3081414,
      "file": "oni-blade/df96de3eaa5934979b1449d48e8ee365a938a8022b1eb6eba5f070607006ad98.webm"
    },
    "mac": {
      "sha256": "53627777d05f40e7fbb645abdab861d62da198e522cf332bab61e9bc994e010a",
      "mime": "video/mp4",
      "bytes": 5356065,
      "file": "oni-blade/53627777d05f40e7fbb645abdab861d62da198e522cf332bab61e9bc994e010a.mp4"
    }
  }
} as const satisfies {
  loop?: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<Record<'starting_soon' | 'brb' | 'ending' | 'just_chatting', { webm: MediaFile; poster: MediaFile }>>
  alert?: { webm: MediaFile; mac: MediaFile }
}
