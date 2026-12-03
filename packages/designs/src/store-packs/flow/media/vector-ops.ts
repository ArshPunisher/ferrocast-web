// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const vectorOpsMedia = {
  loop: {
    webm: {
      sha256: 'fd601efb045b0d301d3e862ca558ba86cb2daddea969f8b4f2f37d9aca268d96',
      mime: 'video/webm',
      bytes: 1193697,
      file: 'vector-ops/fd601efb045b0d301d3e862ca558ba86cb2daddea969f8b4f2f37d9aca268d96.webm',
    },
    poster: {
      sha256: '0e63ecb38f5af9c4fd07156a315e888cebdab8ad49064175d22bb6668e53a415',
      mime: 'image/jpeg',
      bytes: 121863,
      file: 'vector-ops/0e63ecb38f5af9c4fd07156a315e888cebdab8ad49064175d22bb6668e53a415.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'f15f69f2500a18026b90e603c1174316672cd3d094f87a931e7c5db863f0abe1',
        mime: 'video/webm',
        bytes: 584899,
        file: 'vector-ops/f15f69f2500a18026b90e603c1174316672cd3d094f87a931e7c5db863f0abe1.webm',
      },
      poster: {
        sha256: '41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe',
        mime: 'image/jpeg',
        bytes: 50478,
        file: 'vector-ops/41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '95a7a6c255fc9579381aa8c30d8d557c850f585e18f9dfaea879a686613d9f4e',
      mime: 'video/webm',
      bytes: 1532112,
      file: 'vector-ops/95a7a6c255fc9579381aa8c30d8d557c850f585e18f9dfaea879a686613d9f4e.webm',
    },
    mac: {
      sha256: '12c2019bb845c5732dfc46d74688efefee2217b2bfce1bdeed4de32122ce97a7',
      mime: 'video/mp4',
      bytes: 2878527,
      file: 'vector-ops/12c2019bb845c5732dfc46d74688efefee2217b2bfce1bdeed4de32122ce97a7.mp4',
    },
  },
} as const satisfies {
  loop: { webm: MediaFile; poster: MediaFile }
  scenes?: Partial<
    Record<
      'starting_soon' | 'brb' | 'ending' | 'just_chatting',
      { webm: MediaFile; poster: MediaFile }
    >
  >
  alert?: { webm: MediaFile; mac: MediaFile }
}
