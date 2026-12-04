// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const vectorOpsMedia = {
  "loop": {
    "webm": {
      "sha256": "12768b1a2d0b61b0bcbfb526e12d48a98f340439f7241af70f227de31e7b3cb4",
      "mime": "video/webm",
      "bytes": 1193697,
      "file": "vector-ops/12768b1a2d0b61b0bcbfb526e12d48a98f340439f7241af70f227de31e7b3cb4.webm"
    },
    "poster": {
      "sha256": "0e63ecb38f5af9c4fd07156a315e888cebdab8ad49064175d22bb6668e53a415",
      "mime": "image/jpeg",
      "bytes": 121863,
      "file": "vector-ops/0e63ecb38f5af9c4fd07156a315e888cebdab8ad49064175d22bb6668e53a415.jpg"
    }
  },
  "scenes": {
    "just_chatting": {
      "webm": {
        "sha256": "b4d769516fa9b1230199b3486112a76d69cf672e76a57d63cf826344798dfa7d",
        "mime": "video/webm",
        "bytes": 584899,
        "file": "vector-ops/b4d769516fa9b1230199b3486112a76d69cf672e76a57d63cf826344798dfa7d.webm"
      },
      "poster": {
        "sha256": "41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe",
        "mime": "image/jpeg",
        "bytes": 50478,
        "file": "vector-ops/41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe.jpg"
      }
    },
    "brb": {
      "webm": {
        "sha256": "9b218b3a1b254fd80dc11e8e82c2a49ff3c5af309505fce77b87e6860b940cd1",
        "mime": "video/webm",
        "bytes": 940626,
        "file": "vector-ops/9b218b3a1b254fd80dc11e8e82c2a49ff3c5af309505fce77b87e6860b940cd1.webm"
      },
      "poster": {
        "sha256": "71c15cd710142eadeb98c194e2396bd8136ce4bb4bc355e1e4dc45698c619042",
        "mime": "image/jpeg",
        "bytes": 118163,
        "file": "vector-ops/71c15cd710142eadeb98c194e2396bd8136ce4bb4bc355e1e4dc45698c619042.jpg"
      }
    }
  },
  "alert": {
    "webm": {
      "sha256": "846019fe4c8681f1835d76471d63d092818ea1ce1e2067fe563da1fcfbcb0925",
      "mime": "video/webm",
      "bytes": 1308140,
      "file": "vector-ops/846019fe4c8681f1835d76471d63d092818ea1ce1e2067fe563da1fcfbcb0925.webm"
    },
    "mac": {
      "sha256": "53f68d5ffe9cd4a987bffcabc03a3bc2337155135423fb5e8921cfd938426fc4",
      "mime": "video/mp4",
      "bytes": 2255043,
      "file": "vector-ops/53f68d5ffe9cd4a987bffcabc03a3bc2337155135423fb5e8921cfd938426fc4.mp4"
    }
  }
} as const satisfies {
  loop?: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<Record<'starting_soon' | 'brb' | 'ending' | 'just_chatting', { webm: MediaFile; poster: MediaFile }>>
  alert?: { webm: MediaFile; mac: MediaFile }
}
