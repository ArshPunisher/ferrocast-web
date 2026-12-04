// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const ironWolfMedia = {
  loop: {
    webm: {
      sha256: 'c8feebcafd90d6cfbf7ccbac05c481dbbd798572861eab454117c2bfc1711e5c',
      mime: 'video/webm',
      bytes: 1377983,
      file: 'iron-wolf/c8feebcafd90d6cfbf7ccbac05c481dbbd798572861eab454117c2bfc1711e5c.webm',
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
        sha256: 'e26466715aeaf8517436b3486730889374c6a0c3ed749619e2f60a94357694d2',
        mime: 'video/webm',
        bytes: 715192,
        file: 'iron-wolf/e26466715aeaf8517436b3486730889374c6a0c3ed749619e2f60a94357694d2.webm',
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
      sha256: 'd398a7ad227cb93201f462d24c8b2dcdff3c067f5cca1005fe9748d6b8616568',
      mime: 'video/webm',
      bytes: 3212112,
      file: 'iron-wolf/d398a7ad227cb93201f462d24c8b2dcdff3c067f5cca1005fe9748d6b8616568.webm',
    },
    mac: {
      sha256: 'bbbfd51aab62de6d60857e6a32cc657d4352b2d58ddc872be5edb4979ea58d6c',
      mime: 'video/mp4',
      bytes: 5518531,
      file: 'iron-wolf/bbbfd51aab62de6d60857e6a32cc657d4352b2d58ddc872be5edb4979ea58d6c.mp4',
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
