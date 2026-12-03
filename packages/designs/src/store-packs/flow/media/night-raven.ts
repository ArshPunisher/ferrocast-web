// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const nightRavenMedia = {
  "loop": {
    "webm": {
      "sha256": "c9c4317648cd2b1aca80cce753154ae167b937deb0a492642a3e77a537f0e6e4",
      "mime": "video/webm",
      "bytes": 1065373,
      "file": "night-raven/c9c4317648cd2b1aca80cce753154ae167b937deb0a492642a3e77a537f0e6e4.webm"
    },
    "poster": {
      "sha256": "f9e7e08eaa861f1afa422cae071a4c667e1ef56b1dba1e592c55225f31f75e13",
      "mime": "image/jpeg",
      "bytes": 114459,
      "file": "night-raven/f9e7e08eaa861f1afa422cae071a4c667e1ef56b1dba1e592c55225f31f75e13.jpg"
    }
  },
  "scenes": {
    "just_chatting": {
      "webm": {
        "sha256": "a539de230facfb5d0eb083de48ecf010138bdf3c5a8d29c59659ca5eeb01ccfc",
        "mime": "video/webm",
        "bytes": 713944,
        "file": "night-raven/a539de230facfb5d0eb083de48ecf010138bdf3c5a8d29c59659ca5eeb01ccfc.webm"
      },
      "poster": {
        "sha256": "4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf",
        "mime": "image/jpeg",
        "bytes": 54069,
        "file": "night-raven/4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf.jpg"
      }
    }
  },
  "alert": {
    "webm": {
      "sha256": "e72f4088deb382d236be263d0877f1d7feb139ea7bf11c8c674cb964aecf82f9",
      "mime": "video/webm",
      "bytes": 1277569,
      "file": "night-raven/e72f4088deb382d236be263d0877f1d7feb139ea7bf11c8c674cb964aecf82f9.webm"
    },
    "mac": {
      "sha256": "45784902f6642808bf8ea13b4a76f5f16e35d721db9b90f99ae0e6e6d5597bfc",
      "mime": "video/mp4",
      "bytes": 2131898,
      "file": "night-raven/45784902f6642808bf8ea13b4a76f5f16e35d721db9b90f99ae0e6e6d5597bfc.mp4"
    }
  }
} as const satisfies {
  loop: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<Record<'starting_soon' | 'brb' | 'ending' | 'just_chatting', { webm: MediaFile; poster: MediaFile }>>
  alert?: { webm: MediaFile; mac: MediaFile }
}
