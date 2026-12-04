// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const vectorOpsMedia = {
  loop: {
    webm: {
      sha256: 'a01cf12ce2db6a669363dffbeefa40c946a5f93d2de4ed967c818d88fb554a3b',
      mime: 'video/webm',
      bytes: 1193697,
      file: 'vector-ops/a01cf12ce2db6a669363dffbeefa40c946a5f93d2de4ed967c818d88fb554a3b.webm',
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
        sha256: '8a5cfdaaaed82d22b44ad6798f1ed753234b4a80a65320b106078a5e9be6d649',
        mime: 'video/webm',
        bytes: 584899,
        file: 'vector-ops/8a5cfdaaaed82d22b44ad6798f1ed753234b4a80a65320b106078a5e9be6d649.webm',
      },
      poster: {
        sha256: '41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe',
        mime: 'image/jpeg',
        bytes: 50478,
        file: 'vector-ops/41dd29b8908eda647ec5b6bf1115b7494d894ad71db51c78b2f6935154b1dbfe.jpg',
      },
    },
    brb: {
      webm: {
        sha256: '732bbd66d74c5c454a346ad0894523b89aecdb6ac79691878fe1c135d95f3645',
        mime: 'video/webm',
        bytes: 952129,
        file: 'vector-ops/732bbd66d74c5c454a346ad0894523b89aecdb6ac79691878fe1c135d95f3645.webm',
      },
      poster: {
        sha256: '7890d2b799973041654519329b8257421cda09a71869b8883067577236133cca',
        mime: 'image/jpeg',
        bytes: 119293,
        file: 'vector-ops/7890d2b799973041654519329b8257421cda09a71869b8883067577236133cca.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '731d893539fbfdbe14978d6337cc819d92753485ea37cc478d0892828fd7fa17',
      mime: 'video/webm',
      bytes: 1308140,
      file: 'vector-ops/731d893539fbfdbe14978d6337cc819d92753485ea37cc478d0892828fd7fa17.webm',
    },
    mac: {
      sha256: '09ab430ce16dd4918c46d8e570e82ee2f6085f37741a2d680e8a5a134275f7f4',
      mime: 'video/mp4',
      bytes: 2255045,
      file: 'vector-ops/09ab430ce16dd4918c46d8e570e82ee2f6085f37741a2d680e8a5a134275f7f4.mp4',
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
