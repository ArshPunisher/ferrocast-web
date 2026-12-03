// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const ironWolfMedia = {
  loop: {
    webm: {
      sha256: '3345a7ecb347f9922eedfdae96318792f857287fb58b012e57c3c04938d94061',
      mime: 'video/webm',
      bytes: 1377983,
      file: 'iron-wolf/3345a7ecb347f9922eedfdae96318792f857287fb58b012e57c3c04938d94061.webm',
    },
    poster: {
      sha256: '8f188d3284c488075cf08a71fb6c281eca2a1cea54ea708542f9a9e87bbd464f',
      mime: 'image/jpeg',
      bytes: 165087,
      file: 'iron-wolf/8f188d3284c488075cf08a71fb6c281eca2a1cea54ea708542f9a9e87bbd464f.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: '3cd969db2247702af617b9c8969d01e0a7f0a47e3eef513d24c6a803c343d975',
        mime: 'video/webm',
        bytes: 715192,
        file: 'iron-wolf/3cd969db2247702af617b9c8969d01e0a7f0a47e3eef513d24c6a803c343d975.webm',
      },
      poster: {
        sha256: 'dc4bd74ac983c46a66785a3452baba13c995a09a4acf6c59041b7be2b61b1130',
        mime: 'image/jpeg',
        bytes: 96579,
        file: 'iron-wolf/dc4bd74ac983c46a66785a3452baba13c995a09a4acf6c59041b7be2b61b1130.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '22bbd1fe530a07f590c709e1e091f68efcd8e6abd8d926469f48010df435dba0',
      mime: 'video/webm',
      bytes: 1645333,
      file: 'iron-wolf/22bbd1fe530a07f590c709e1e091f68efcd8e6abd8d926469f48010df435dba0.webm',
    },
    mac: {
      sha256: '76e5d483123bb8c7c67a761501944fa9888d5876c63e827e75c155b9e0d6c451',
      mime: 'video/mp4',
      bytes: 2265202,
      file: 'iron-wolf/76e5d483123bb8c7c67a761501944fa9888d5876c63e827e75c155b9e0d6c451.mp4',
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
