// Written by scripts/prepare-flow-media.mjs: do not edit.
import type { MediaFile } from '../types'

export const nightRavenMedia = {
  loop: {
    webm: {
      sha256: '869a99e2efe9970fe00d60f36f543be04c1a2a19f31413673ec2b5e4e17b5d5b',
      mime: 'video/webm',
      bytes: 1065373,
      file: 'night-raven/869a99e2efe9970fe00d60f36f543be04c1a2a19f31413673ec2b5e4e17b5d5b.webm',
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
        sha256: 'd5b1cf0c3e9ee003f12b7e63770580322509f8c0ef4239d1011201cb5e3c22d7',
        mime: 'video/webm',
        bytes: 713944,
        file: 'night-raven/d5b1cf0c3e9ee003f12b7e63770580322509f8c0ef4239d1011201cb5e3c22d7.webm',
      },
      poster: {
        sha256: '4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf',
        mime: 'image/jpeg',
        bytes: 54069,
        file: 'night-raven/4fb1340e4a026cdb6ce3f45df1ca9e32d70bb879661710b3f6c91a45a86c41bf.jpg',
      },
    },
    brb: {
      webm: {
        sha256: 'e3ce791c2f24d00d0e46f649c875ee98619d0692dd76ff7287219df68a7f5fa9',
        mime: 'video/webm',
        bytes: 783004,
        file: 'night-raven/e3ce791c2f24d00d0e46f649c875ee98619d0692dd76ff7287219df68a7f5fa9.webm',
      },
      poster: {
        sha256: '1f8a3c724056468063b3f93ae9330b0d895a593b3035c8f16211e7918016d6a7',
        mime: 'image/jpeg',
        bytes: 104624,
        file: 'night-raven/1f8a3c724056468063b3f93ae9330b0d895a593b3035c8f16211e7918016d6a7.jpg',
      },
    },
  },
  alert: {
    webm: {
      sha256: '0708828fdf173e4b689d510658ac56e056e069aff6cf98d26dbe259ac3de22ed',
      mime: 'video/webm',
      bytes: 2946252,
      file: 'night-raven/0708828fdf173e4b689d510658ac56e056e069aff6cf98d26dbe259ac3de22ed.webm',
    },
    mac: {
      sha256: '5e4d2794ae3bcd8093416c05dec7f06ffcf1cf04a77f947e9e16841b032f3d3a',
      mime: 'video/mp4',
      bytes: 5465987,
      file: 'night-raven/5e4d2794ae3bcd8093416c05dec7f06ffcf1cf04a77f947e9e16841b032f3d3a.mp4',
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
