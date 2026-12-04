// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const oniBladeMedia = {
  loop: {
    webm: {
      sha256: '95130a3da62d3439228fa9ae56958c93988e42e7ef8641b4020d26f93a50db4b',
      mime: 'video/webm',
      bytes: 1237945,
      file: 'oni-blade/95130a3da62d3439228fa9ae56958c93988e42e7ef8641b4020d26f93a50db4b.webm',
    },
    poster: {
      sha256: 'bbc4521d4da1399f78dd841918fb5fe8c20cfe396045f869c524e9e30a70a678',
      mime: 'image/jpeg',
      bytes: 92348,
      file: 'oni-blade/bbc4521d4da1399f78dd841918fb5fe8c20cfe396045f869c524e9e30a70a678.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'de29dfb9437d12413bb1338cb9b5e456754d6a0e305ebb53d4ba82789aa95414',
        mime: 'video/webm',
        bytes: 663788,
        file: 'oni-blade/de29dfb9437d12413bb1338cb9b5e456754d6a0e305ebb53d4ba82789aa95414.webm',
      },
      poster: {
        sha256: 'b80254b699e07631041b57f6fb7d3e40652ec131cba830d8ec97e6e3cca980d6',
        mime: 'image/jpeg',
        bytes: 42008,
        file: 'oni-blade/b80254b699e07631041b57f6fb7d3e40652ec131cba830d8ec97e6e3cca980d6.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '1a016c2311b5cf50e37ff0f02f637c59368234e2833859d2875f464dcb41d37f',
      mime: 'video/webm',
      bytes: 3081414,
      file: 'oni-blade/1a016c2311b5cf50e37ff0f02f637c59368234e2833859d2875f464dcb41d37f.webm',
    },
    mac: {
      sha256: 'dd7ce0b06062528a256554fab801e840437c33725d73537ab3f246e2a62b01d7',
      mime: 'video/mp4',
      bytes: 5356065,
      file: 'oni-blade/dd7ce0b06062528a256554fab801e840437c33725d73537ab3f246e2a62b01d7.mp4',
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
