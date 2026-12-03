// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const nightRavenMedia = {
  loop: {
    webm: {
      sha256: 'df2c1c62bd9e2b41c83bc48b35a67c0a6fbe42e3e7c5534aec8b32715b465a02',
      mime: 'video/webm',
      bytes: 1065373,
      file: 'night-raven/df2c1c62bd9e2b41c83bc48b35a67c0a6fbe42e3e7c5534aec8b32715b465a02.webm',
    },
    poster: {
      sha256: 'f9e7e08eaa861f1afa422cae071a4c667e1ef56b1dba1e592c55225f31f75e13',
      mime: 'image/jpeg',
      bytes: 114459,
      file: 'night-raven/f9e7e08eaa861f1afa422cae071a4c667e1ef56b1dba1e592c55225f31f75e13.jpg',
    },
  },
  scenes: {
    just_chatting: {
      webm: {
        sha256: 'b5a630f887f14637cc52ba045eb15c9c5705200fd38c18069dfa21c8f73f4597',
        mime: 'video/webm',
        bytes: 713944,
        file: 'night-raven/b5a630f887f14637cc52ba045eb15c9c5705200fd38c18069dfa21c8f73f4597.webm',
      },
      poster: {
        sha256: '4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf',
        mime: 'image/jpeg',
        bytes: 54069,
        file: 'night-raven/4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '9d530fced855801b85f5d95a7f916a24cf7a1efabc37d1314eb42fa99c8af2cc',
      mime: 'video/webm',
      bytes: 1277569,
      file: 'night-raven/9d530fced855801b85f5d95a7f916a24cf7a1efabc37d1314eb42fa99c8af2cc.webm',
    },
    mac: {
      sha256: 'b352fc01e7834bf08c9ed566f2e64f2ec34336da0ec02188f0377ecee2aa5534',
      mime: 'video/mp4',
      bytes: 2131898,
      file: 'night-raven/b352fc01e7834bf08c9ed566f2e64f2ec34336da0ec02188f0377ecee2aa5534.mp4',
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
