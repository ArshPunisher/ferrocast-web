// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const nightRavenMedia = {
  "loop": {
    "webm": {
      "sha256": "fd96142a66081bb641e1020a370d038705dec11cb5e27cab514afa996eef0e10",
      "mime": "video/webm",
      "bytes": 1065373,
      "file": "night-raven/fd96142a66081bb641e1020a370d038705dec11cb5e27cab514afa996eef0e10.webm"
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
        "sha256": "7982f109be21af38e43bd25e2dacce6b14396cc2e881d6a69323253de868c6ee",
        "mime": "video/webm",
        "bytes": 713944,
        "file": "night-raven/7982f109be21af38e43bd25e2dacce6b14396cc2e881d6a69323253de868c6ee.webm"
      },
      "poster": {
        "sha256": "4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf",
        "mime": "image/jpeg",
        "bytes": 54069,
        "file": "night-raven/4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf.jpg"
      }
    },
    "brb": {
      "webm": {
        "sha256": "bfe542e5dd201d38be6d27e69c57f04387452c482e6acb7e6cd068d7af816e36",
        "mime": "video/webm",
        "bytes": 777003,
        "file": "night-raven/bfe542e5dd201d38be6d27e69c57f04387452c482e6acb7e6cd068d7af816e36.webm"
      },
      "poster": {
        "sha256": "37061019874275a40574bfd00ce70999e906ab44147c9f3866e4d18fd95f3d70",
        "mime": "image/jpeg",
        "bytes": 103646,
        "file": "night-raven/37061019874275a40574bfd00ce70999e906ab44147c9f3866e4d18fd95f3d70.jpg"
      }
    }
  },
  "alert": {
    "webm": {
      "sha256": "6f1fb0ffec3a75fa4dc096740d809cdffa645ce41e59e80558b57aed8b97fb62",
      "mime": "video/webm",
      "bytes": 2946252,
      "file": "night-raven/6f1fb0ffec3a75fa4dc096740d809cdffa645ce41e59e80558b57aed8b97fb62.webm"
    },
    "mac": {
      "sha256": "a0a1a69b55855d7516b27d0db7937936c0ad79ff9099fb16d866a6b919c12c63",
      "mime": "video/mp4",
      "bytes": 5465985,
      "file": "night-raven/a0a1a69b55855d7516b27d0db7937936c0ad79ff9099fb16d866a6b919c12c63.mp4"
    }
  }
} as const satisfies {
  loop?: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<Record<'starting_soon' | 'brb' | 'ending' | 'just_chatting', { webm: MediaFile; poster: MediaFile }>>
  alert?: { webm: MediaFile; mac: MediaFile }
}
