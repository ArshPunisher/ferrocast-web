// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const vectorOpsMedia = {
  "loop": {
    "webm": {
      "sha256": "2431fdfb92599c9a32dbc45d8c7ec834096dcd03a3a38e6cb7c1cc0593ec96dc",
      "mime": "video/webm",
      "bytes": 1193697,
      "file": "vector-ops/2431fdfb92599c9a32dbc45d8c7ec834096dcd03a3a38e6cb7c1cc0593ec96dc.webm"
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
        "sha256": "bcf15b501054a51ad812aaee7e14f8109e0c161d85ca012316f5dac43b3814ac",
        "mime": "video/webm",
        "bytes": 584899,
        "file": "vector-ops/bcf15b501054a51ad812aaee7e14f8109e0c161d85ca012316f5dac43b3814ac.webm"
      },
      "poster": {
        "sha256": "41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe",
        "mime": "image/jpeg",
        "bytes": 50478,
        "file": "vector-ops/41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe.jpg"
      }
    }
  },
  "alert": {
    "webm": {
      "sha256": "cdc74fd5b1daf3c1b501bb04804a96176ac7999e804174f446609616d3f3dfbb",
      "mime": "video/webm",
      "bytes": 1307014,
      "file": "vector-ops/cdc74fd5b1daf3c1b501bb04804a96176ac7999e804174f446609616d3f3dfbb.webm"
    },
    "mac": {
      "sha256": "d61add14656d9a176fb4d6f13530c383cd882bae892177951523f6ec0cce6ee7",
      "mime": "video/mp4",
      "bytes": 2266138,
      "file": "vector-ops/d61add14656d9a176fb4d6f13530c383cd882bae892177951523f6ec0cce6ee7.mp4"
    }
  }
} as const satisfies {
  loop: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<Record<'starting_soon' | 'brb' | 'ending' | 'just_chatting', { webm: MediaFile; poster: MediaFile }>>
  alert?: { webm: MediaFile; mac: MediaFile }
}
