// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const phoenixRiseMedia = {
  "loop": {
    "webm": {
      "sha256": "acd3cb1a78d473134fa5327a014d2d072bf8c1efeaa9e6742047a29164a86887",
      "mime": "video/webm",
      "bytes": 1756749,
      "file": "phoenix-rise/acd3cb1a78d473134fa5327a014d2d072bf8c1efeaa9e6742047a29164a86887.webm"
    },
    "poster": {
      "sha256": "001934320dcdfc26737af3d35ffc07fe02530c1c72b26c639e8f87869adff4e3",
      "mime": "image/jpeg",
      "bytes": 145638,
      "file": "phoenix-rise/001934320dcdfc26737af3d35ffc07fe02530c1c72b26c639e8f87869adff4e3.jpg"
    }
  },
  "scenes": {
    "just_chatting": {
      "webm": {
        "sha256": "bfd340187a731e570dacc2a748b497a57ab1c62d7d2641e1378c36151ac58374",
        "mime": "video/webm",
        "bytes": 1103225,
        "file": "phoenix-rise/bfd340187a731e570dacc2a748b497a57ab1c62d7d2641e1378c36151ac58374.webm"
      },
      "poster": {
        "sha256": "73a1a7a1cb6fb3831f5552093ed562b42b105f765eb9140c882d0d40bb3ae673",
        "mime": "image/jpeg",
        "bytes": 73176,
        "file": "phoenix-rise/73a1a7a1cb6fb3831f5552093ed562b42b105f765eb9140c882d0d40bb3ae673.jpg"
      }
    },
    "brb": {
      "webm": {
        "sha256": "657c552e58aca6eb34255df7fea9807fc832e463d448ac3d6d89adf4871179dc",
        "mime": "video/webm",
        "bytes": 1296427,
        "file": "phoenix-rise/657c552e58aca6eb34255df7fea9807fc832e463d448ac3d6d89adf4871179dc.webm"
      },
      "poster": {
        "sha256": "d1e5d04dd6b77409860b7398717486767af785173275b5bbb42461399907f3b2",
        "mime": "image/jpeg",
        "bytes": 139012,
        "file": "phoenix-rise/d1e5d04dd6b77409860b7398717486767af785173275b5bbb42461399907f3b2.jpg"
      }
    }
  },
  "alert": {
    "webm": {
      "sha256": "457c8dcdbc822733cd8ecf23f60f9e381502d8197e69c6cb157cb95969cc64fe",
      "mime": "video/webm",
      "bytes": 3713559,
      "file": "phoenix-rise/457c8dcdbc822733cd8ecf23f60f9e381502d8197e69c6cb157cb95969cc64fe.webm"
    },
    "mac": {
      "sha256": "8cd2098a600e901859e341ebb2524e07a8c5fe66bf372b70cf9299b1ecc08ad4",
      "mime": "video/mp4",
      "bytes": 6434271,
      "file": "phoenix-rise/8cd2098a600e901859e341ebb2524e07a8c5fe66bf372b70cf9299b1ecc08ad4.mp4"
    }
  }
} as const satisfies {
  loop?: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<Record<'starting_soon' | 'brb' | 'ending' | 'just_chatting', { webm: MediaFile; poster: MediaFile }>>
  alert?: { webm: MediaFile; mac: MediaFile }
}
